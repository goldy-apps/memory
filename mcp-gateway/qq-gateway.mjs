import { createHash } from 'node:crypto';
import { validateQQGrant } from './qq-mail.mjs';
import { readJsonBody } from './request-utils.mjs';

const operations = {
 '/mail/qq/status':['GET','status'],
 '/mail/qq/bind':['POST','bind'],
 '/mail/qq/unbind':['POST','unbind'],
 '/mail/qq/messages':['GET','list'],
 '/mail/qq/changes':['POST','changes'],
 '/mail/qq/message':['GET','read'],
 '/mail/qq/send':['POST','send']
};
const site='https://goldy-apps.github.io';
const boundedUid=v=>typeof v==='string'&&/^[1-9][0-9]{0,9}$/.test(v)&&Number(v)<=0xffffffff;
const result=(status,body)=>({status,body});
const bucket={bind:[2,60000],unbind:[8,60000],list:[30,60000],changes:[30,60000],read:[30,60000],send:[5,3600000]};
export function makeQQLimit(db,now=Date.now,provider='qq'){
 return (uid,op)=>{
  const [max,period]=bucket[op];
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
export function makeQQGateway({verifyIdentity,store,invoke,limit,diagnostic=()=>{},provider='qq'}){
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
   stage='limit';if(!await limit(uid,op))return result(429,{error:'retry_later'});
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
   if(op==='send'){
    let body;
    try{body=await readJsonBody(req,210000);}catch{return result(400,{error:'invalid_message'});}
    const {to,subject,text}=body||{};
    if(typeof to!=='string'||typeof subject!=='string'||typeof text!=='string')return result(400,{error:'invalid_message'});
    stage='lambda_send';const sent=await invoke('send',grant,{to,subject,text});
    if(sent?.status!=='accepted'||sent?.provider!==provider+'-smtp')return result(502,{error:'send_not_confirmed'});
    return result(200,{status:'accepted'});
   }
   const kind=u.searchParams.get('folder')||'inbox';
   if(kind!=='sent'&&kind!=='inbox')return result(400,{error:'invalid_folder'});
   if(op==='changes'){
    let body;try{body=await readJsonBody(req,12000)}catch{return result(400,{error:'invalid_cursor'})}
    const cursor=body?.cursor||null,known=body?.known||[];
    if(cursor&&(!/^[0-9]{1,32}$/.test(cursor.validity)||!Number.isSafeInteger(cursor.next)||cursor.next<1||cursor.next>0x100000000)||!Array.isArray(known)||known.length>500||known.some(x=>!boundedUid(String(x))))return result(400,{error:'invalid_cursor'});
    stage='lambda_changes';const d=await invoke('changes',grant,{kind,cursor,known:known.map(Number)});
    if(!d?.cursor||!Array.isArray(d.rows)||!Array.isArray(d.removed))return result(502,{error:'qq_delta_unavailable'});
    return result(200,{cursor:d.cursor,gap:d.gap,messages:d.rows.map(m=>({id:kind+'-'+m.uid,from:m.from,to:m.to||'',subject:m.subject,internalDate:Date.parse(m.date)||0,labelIds:[kind==='sent'?'SENT':'INBOX']})),removed:d.removed.map(id=>kind+'-'+id)});
   }
   if(op==='list'){
    stage='lambda_list';const rows=await invoke('list',grant,{kind,limit:25});
    return result(200,{messages:rows.map(m=>({id:kind+'-'+m.uid,from:m.from,to:m.to||'',subject:m.subject,internalDate:Date.parse(m.date)||0,labelIds:[kind==='sent'?'SENT':'INBOX']}))});
   }
   const index=u.searchParams.get('attachment'), raw=u.searchParams.get('uid');
   if(!boundedUid(raw)||(index!==null&&!/^(0|[1-9][0-9]?)$/.test(index)))return result(400,{error:'invalid_message'});
   stage='lambda_read';const value=await invoke('read',grant,{kind,uid:Number(raw),...(index!==null?{attachment:Number(index)}:{})});
   return result(200,value);
  } catch (error) {
   const allowed=['lambda_timeout','lambda_transport','lambda_function','lambda_response','qq_auth_failed','qq_timeout','qq_imap_failed','qq_message_missing','qq_message_limit','qq_source_incomplete','qq_mime_failed','qq_cursor_unavailable','unsupported_operation','relay_budget_limit'];
   const category=allowed.includes(error?.code)?error.code:'operation_failed';
   diagnostic({op,stage,category,elapsedMs:Math.max(0,Date.now()-start)});
   return result(category==='relay_budget_limit'?429:category==='qq_auth_failed'?409:category==='qq_message_missing'?404:category==='qq_message_limit'?413:category.includes('timeout')?504:502,{error:op==='send'?'send_not_confirmed':category==='qq_auth_failed'?'qq_auth_failed':op==='bind'?'qq_login_not_verified':'qq_operation_failed',category});
  }
 };
}
