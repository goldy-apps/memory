import {executionDigest,signExecution} from './mail-relay-execution.mjs';
import {stageMailPayload,LARGE_ATTACH_BYTES,LARGE_JSON_BYTES} from './mail-chunk-pull.mjs';
import {validSendId,stableMessageId,legacySendId} from './mail-send-ledger.mjs';
import { createHash } from 'node:crypto';
import { validateQQGrant } from './qq-mail.mjs';
import { validateOutgoing,MAX_SEND_JSON } from './mail-outgoing.mjs';
import { readJsonBody } from './request-utils.mjs';

const operations = {
 '/mail/qq/status':['GET','status'],
 '/mail/qq/bind':['POST','bind'],
 '/mail/qq/unbind':['POST','unbind'],
 '/mail/qq/messages':['GET','list'],
 '/mail/qq/changes':['POST','changes'],
 '/mail/qq/message':['GET','read'],
 '/mail/qq/send':['POST','send'],
 '/mail/qq/send-capabilities':['GET','capabilities'],
 '/mail/qq/metadata':['POST','metadata'],
 '/mail/qq/send-v2':['POST','send_v2'],
 '/mail/qq/send-status':['GET','send_status']
};
const site='https://goldy-apps.github.io';
const boundedUid=v=>typeof v==='string'&&/^[1-9][0-9]{0,9}$/.test(v)&&Number(v)<=0xffffffff;
const result=(status,body)=>({status,body});
// Old clients display body.error verbatim and save the draft on non-2xx.
// Do not return a prior success receipt to a client that supplied no intent ID.
const legacyDuplicate=()=>result(409,{
 error:'旧版邮件重复请求已拦截，草稿已保留。请刷新升级邮箱，先核查已发送记录，再决定是否主动重新发送。 / Duplicate request blocked. Draft retained. Refresh to upgrade Mail and check Sent before sending again.',
 code:'legacy_send_upgrade_required',keepDraft:true,upgradeRequired:true,retryable:false
});
const normalizeRow=(m,kind)=>({id:kind+'-'+m.uid,from:m.from,to:m.to||'',subject:m.subject,internalDate:Date.parse(m.date)||0,labelIds:[kind==='sent'?'SENT':'INBOX'],...(m.attachmentMetadataVersion===1?{attachmentMetadataVersion:1,hasAttachments:m.hasAttachments===true,attachments:m.attachments||[],inlineAttachments:m.inlineAttachments||[]}:{})});
const bucket={bind:[2,60000],unbind:[8,60000],list:[30,60000],changes:[30,60000],read:[30,60000],send:[5,3600000],send_v2:[5,3600000],capabilities:[20,60000],metadata:[30,60000],send_status:[15,60000]};
export function makeQQLimit(db,now=Date.now,provider='qq'){
 return (uid,op)=>{
  if(op==='send_v2')op='send';const [max,period]=bucket[op];
  const time=now(),ref=db.collection(provider==='qq'?'goldyMcpQQMailLimitsV1':'goldyMcpAliMailLimitsV1').doc(createHash('sha256').update(uid+'|'+op).digest('hex'));
  return db.runTransaction(async tx=>{
   const snap=await tx.get(ref),row=snap.exists?snap.data():null;
   const start=Math.floor(time/period)*period, count=row?.start===start?row.count:0;
   if(count>=max)return false;
   tx.set(ref,{start,count:count+1});
   return true;
  });
 };
}
export function makeQQGateway({verifyIdentity,store,invoke,limit,ledger,allowChunkPull=false,executionKey=null,diagnostic=()=>{},provider='qq'}){
 if(!['qq','ali'].includes(provider))throw Error('Unsupported mailbox provider');
 const routes=provider==='qq'?operations:Object.fromEntries(Object.entries(operations).map(([path,value])=>[path.replace('/mail/qq/','/mail/ali/'),value]));
 return async(req)=>{
  const u=new URL(req.url||'/',site), spec=routes[u.pathname];
  if(!Object.hasOwn(routes,u.pathname)||!spec)return result(404,{error:'not_found'});
  const [method,op]=spec;
  if(req.method!==method)return result(405,{error:'method_not_allowed'});
  const match=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/);
  if(!match||match[1].length>12000)return result(401,{error:'sign_in_required'});
  let uid;
  try{uid=await verifyIdentity(match[1]);}catch{return result(401,{error:'sign_in_required'});}
  if(typeof uid!=='string'||!uid)return result(401,{error:'verified_account_required'});
  let stage='grant';const start=Date.now();
  try{
   if(op==='status'){
    const grant=await store.get(uid);
    return result(200,grant?{linked:true,email:grant.email}:{linked:false});
   }
   stage='limit';if(op!=='send'&&!await limit(uid,op))return result(429,{error:'retry_later'});
   if(op==='bind'){
    let grant;
    try{grant=validateQQGrant(await readJsonBody(req,2048),provider);}catch{return result(400,{error:'invalid_qq_credentials'});}
    stage='lambda_verify';const validated=await invoke('verify',grant);
    if(validated?.verified!==true)return result(502,{error:'qq_login_not_verified'});
    stage='grant_save';await store.save(uid,grant);
    return result(200,{linked:true,email:grant.email});
   }
   if(op==='unbind'){stage='grant_revoke';await store.revoke(uid);return result(200,{linked:false});}
   stage='grant_read';const grant=await store.get(uid);
   if(!grant)return result(409,{error:'qq_not_linked'});
   if(op==='capabilities'){
    stage='relay_capabilities';const caps=await invoke('capabilities',grant);
    if(caps?.protocol!==2||caps.enabled!==true)return result(503,{error:'send_v2_unavailable'});
    return result(200,{...caps,maxAttachmentBytes:allowChunkPull&&caps.chunkPullProtocol===1?Math.min(caps.maxAttachmentBytes,LARGE_ATTACH_BYTES):Math.min(caps.maxAttachmentBytes,2*1024*1024),email:grant.email});
   }
   if(op==='send_status'){
    const id=u.searchParams.get('sendId');if(!validSendId(id)||!ledger)return result(400,{error:'invalid_send_id'});
    const row=await ledger.get(uid,provider,grant.email,id);
    if(!row)return result(200,{status:'unknown'});
    let sentRecordConfirmed=Boolean(row.receipt?.sentRecordConfirmed);if(u.searchParams.get('verify')==='1')try{sentRecordConfirmed=(await invoke('send_status',grant,{messageId:stableMessageId(id,grant.email)}))?.sentRecordConfirmed===true}catch{}
    return result(200,{status:row.status,sentRecordConfirmed,messageId:row.messageId});
   }
   if(op==='send_v2'||op==='send'){
    let body,legacyWithoutId=false;
    try{
     const raw=await readJsonBody(req,op==='send'?210000:allowChunkPull?LARGE_JSON_BYTES:MAX_SEND_JSON);
     if(op==='send'){
      if(raw?.cc||raw?.bcc||raw?.attachments?.length)return result(400,{error:'use_send_v2'});
      if(raw?.provider!==undefined&&raw.provider!==provider||raw?.expectedFrom!==undefined&&String(raw.expectedFrom).toLowerCase()!==grant.email.toLowerCase())return result(400,{error:'invalid_message_or_account'});
      // Legacy requests have no intent ID. Canonicalize first, then derive a
      // stable scoped ID; identical old requests are never sent twice.
      const explicit=raw?.sendId!==undefined;legacyWithoutId=!explicit;
      body=validateOutgoing({...raw,provider,expectedFrom:grant.email,sendId:explicit?raw.sendId:'00000000-0000-4000-8000-000000000000',cc:'',bcc:'',attachments:[]},{email:grant.email,provider});
      if(!explicit)body.sendId=legacySendId(uid,provider,grant.email,body);
     }else body=validateOutgoing(raw,{email:grant.email,provider,maxAttachmentBytes:allowChunkPull?LARGE_ATTACH_BYTES:2*1024*1024});
    }catch(e){return result(e.status===413?413:400,{error:'invalid_message_or_account'});}
    const large=body.attachments.reduce((n,a)=>n+a.size,0)>2*1024*1024;
    if(large){const caps=await invoke('capabilities',grant,{});if(!allowChunkPull||caps?.chunkPullProtocol!==1||caps.maxAttachmentBytes<body.attachments.reduce((n,a)=>n+a.size,0))return result(413,{error:'relay_large_unavailable'});}
    if(!ledger)return result(503,{error:'send_ledger_unavailable'});
    if(op==='send'){
     // A known ID-less replay must show the upgrade prompt even if the
     // original request already exhausted this account's send quota.
     if(legacyWithoutId&&await ledger.get(uid,provider,grant.email,body.sendId))return legacyDuplicate();
     if(!await limit(uid,op)){
      if(legacyWithoutId&&await ledger.get(uid,provider,grant.email,body.sendId))return legacyDuplicate();
      return result(429,{error:'retry_later'});
     }
    }
    const claim=await ledger.claim(uid,provider,grant.email,body);
    if(!claim.claimed){
     if(legacyWithoutId)return legacyDuplicate();
     if(claim.row.receipt)return result(200,claim.row.receipt);
     return result(409,{error:claim.row.status==='conflict'?'send_id_conflict':'send_not_confirmed'});
    }
    stage='relay_send_v2';let sent;
    const execute=async(op,input)=>{const ticket=executionKey?signExecution(executionKey,await ledger.issue(uid,provider,grant.email,body,executionDigest(provider,op,grant.email,input))):undefined;
     return invoke(op,grant,input,ticket);};
    if(large){const staged=stageMailPayload(body);try{sent=await execute('send_pull_v1',staged.descriptor);}finally{staged.release();}}
    else sent=await execute('send_v2',body);
    if(sent?.protocol!==2||sent.provider!==provider+'-smtp'||sent.from!==grant.email)return result(502,{error:'send_not_confirmed'});
    await ledger.record(uid,provider,grant.email,body.sendId,sent);
    return result(200,sent);
   }
   const kind=u.searchParams.get('folder')||'inbox';
   if(kind!=='sent'&&kind!=='inbox')return result(400,{error:'invalid_folder'});
   if(op==='metadata'){
    let input;try{input=await readJsonBody(req,4096)}catch{return result(400,{error:'invalid_metadata_ids'})}
    if(!Array.isArray(input?.ids)||input.ids.length>40||!input.ids.length||input.ids.some(x=>!boundedUid(String(x))))return result(400,{error:'invalid_metadata_ids'});
    const rows=await invoke('metadata',grant,{kind,ids:input.ids.map(Number)});
    if(!Array.isArray(rows))return result(502,{error:'invalid_metadata_response'});
    return result(200,{messages:rows.map(m=>normalizeRow(m,kind))});
   }
   if(op==='changes'){
    let body;try{body=await readJsonBody(req,12000)}catch{return result(400,{error:'invalid_cursor'})}
    const cursor=body?.cursor||null,known=body?.known||[];
    if(cursor&&(!/^[0-9]{1,32}$/.test(cursor.validity)||!Number.isSafeInteger(cursor.next)||cursor.next<1||cursor.next>0x100000000)||!Array.isArray(known)||known.length>500||known.some(x=>!boundedUid(String(x))))return result(400,{error:'invalid_cursor'});
    stage='lambda_changes';const d=await invoke('changes',grant,{kind,cursor,known:known.map(Number)});
    if(!d?.cursor||!Array.isArray(d.rows)||!Array.isArray(d.removed))return result(502,{error:'qq_delta_unavailable'});
    return result(200,{cursor:d.cursor,gap:d.gap,messages:d.rows.map(m=>normalizeRow(m,kind)),removed:d.removed.map(id=>kind+'-'+id)});
   }
   if(op==='list'){
    stage='lambda_list';const rows=await invoke('list',grant,{kind,limit:25});
    return result(200,{messages:rows.map(m=>normalizeRow(m,kind))});
   }
   const index=u.searchParams.get('attachment'), raw=u.searchParams.get('uid');
   if(!boundedUid(raw)||(index!==null&&!/^(0|[1-9][0-9]?)$/.test(index)))return result(400,{error:'invalid_message'});
   stage='lambda_read';const value=await invoke('read',grant,{kind,uid:Number(raw),...(index!==null?{attachment:Number(index)}:{})});
   return result(200,value);
  } catch (error) {
   const allowed=['lambda_timeout','lambda_transport','lambda_function','lambda_response','qq_auth_failed','qq_timeout','qq_imap_failed','qq_message_missing','qq_message_limit','qq_source_incomplete','qq_mime_failed','qq_cursor_unavailable','unsupported_operation','relay_budget_limit'];
   const category=allowed.includes(error?.code)?error.code:'operation_failed';
   diagnostic({op,stage,category,elapsedMs:Math.max(0,Date.now()-start)});
   return result(category==='relay_budget_limit'?429:category==='qq_auth_failed'?409:category==='qq_message_missing'?404:category==='qq_message_limit'?413:category.includes('timeout')?504:502,{error:['send','send_v2'].includes(op)?'send_not_confirmed':category==='qq_auth_failed'?'qq_auth_failed':op==='bind'?'qq_login_not_verified':'qq_operation_failed',category});
  }
 };
}
