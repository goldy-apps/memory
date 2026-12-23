// Tencent CAM-authenticated Function URL: per-function resource-level permission.
// Official signing reference: https://cloud.tencent.com/document/product/583/96100
import {createHash,createHmac} from 'node:crypto';
import {relayKey,seal,open} from './mail-relay-envelope.mjs';
const codes=new Set(['qq_auth_failed','qq_timeout','qq_imap_failed','qq_message_missing','qq_message_limit','qq_source_incomplete','qq_mime_failed','qq_cursor_unavailable','unsupported_operation','send_not_confirmed']);
const failure=code=>Object.assign(Error('Private mailbox relay not confirmed'),{code});
const hash=s=>createHash('sha256').update(s).digest('hex');
const mac=(key,s)=>createHmac('sha256',key).update(s).digest();
export function signCamCall({secretId,secretKey,uin,host,payload,timestamp=Math.floor(Date.now()/1000)}){
 if(!/^[0-9]{6,20}$/.test(uin)||!/^\d+-[a-z0-9]+\.ap-guangzhou\.tencentscf\.com$/.test(host)||!secretId||!secretKey||!Number.isSafeInteger(timestamp))throw Error('relay_target_invalid');
 const date=new Date(timestamp*1000).toISOString().slice(0,10),scope=date+'/scf/tc3_request',signed='content-type;host';
 const canonical=['POST','/','','content-type:application/json\nhost:'+host+'\n',signed,hash(payload)].join('\n');
 const toSign=['TC3-HMAC-SHA256',timestamp,scope,hash(canonical)].join('\n');
 const sig=mac(mac(mac(mac('TC3'+secretKey,date),'scf'),'tc3_request'),toSign).toString('hex');
 return {'Content-Type':'application/json','Authorization':'TC3-HMAC-SHA256 Credential='+secretId+'/'+scope+', SignedHeaders='+signed+', Signature='+sig,'X-Scf-Cam-Uin':uin,'X-Scf-Cam-Timestamp':String(timestamp)};
}
export function makeCamCall({url,uin,secretId,secretKey,fetcher=fetch}){
 const u=new URL(url);
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash||u.pathname!=='/'||!/^\d+-[a-z0-9]+\.ap-guangzhou\.tencentscf\.com$/.test(u.hostname))throw Error('relay_target_invalid');
 return async (frame,timeout=28000)=>{
  const payload=JSON.stringify(frame),headers=signCamCall({secretId,secretKey,uin,host:u.hostname,payload});
  const res=await fetcher(u.href,{method:'POST',headers,body:payload,signal:AbortSignal.timeout(timeout),redirect:'error',cache:'no-store'});
  if(!res.ok)throw failure('lambda_transport');
  // Bound response before JSON parsing; never log raw response.
  const reader=res.body.getReader();let size=0,parts=[];try{while(true){const x=await reader.read();if(x.done)break;size+=x.value.byteLength;if(size>6*1024*1024)throw failure('lambda_response');parts.push(Buffer.from(x.value))}}finally{try{await reader.cancel()}catch{}}
  const raw=Buffer.concat(parts).toString('utf8');return {frame:JSON.parse(raw),bytes:size};
 };
}
export function createTencentInvoke({invokeFrame,key,budget}){
 const master=relayKey(key);
 return async(provider,op,grant,input,ticket)=>{
  if(!['qq','ali'].includes(provider))throw failure('unsupported_operation');
  const request=seal(master,'request',{provider,op,grant,input,...(ticket?{ticket}:{})});
  const extra=op==='send_pull_v1'?2*(input.length+input.count*1024):0;
  const settle=budget?await budget(op,extra):null;let response;
  // No automatic retry after uncertain SMTP acceptance.
  try{response=await invokeFrame(request,op==='send_pull_v1'?90000:28000)}catch(e){throw failure(/timeout/i.test(String(e?.name||e?.code||''))?'lambda_timeout':'lambda_transport')}
  if(settle)try{await settle(response.bytes)}catch{}
  let reply;try{reply=open(master,'response',response.frame,{expectId:request.id})}catch{throw failure('lambda_response')}
  if(reply?.ok!==true)throw failure(codes.has(reply?.error)?reply.error:'lambda_response');return reply.value;
 };
}
export async function initializeTencentInvoke(env,budget){
 const secretId=String(env.GOLDY_TENCENT_SCF_SECRET_ID||'').trim(),secretKey=String(env.GOLDY_TENCENT_SCF_SECRET_KEY||'').trim(),uin=String(env.GOLDY_TENCENT_SCF_UIN||'').trim();
 if(!secretId||!secretKey||!uin)throw Error('relay_credentials_missing');
 return createTencentInvoke({invokeFrame:makeCamCall({url:env.GOLDY_TENCENT_SCF_URL,secretId,secretKey,uin}),key:env.GOLDY_TENCENT_MAIL_RELAY_KEY,budget});
}

