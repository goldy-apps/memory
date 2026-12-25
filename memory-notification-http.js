/* Optional transport factory, not initialized by the candidate app. Supply the approved
   HTTPS gateway origin and the shared module's actual current app/device binding. */
(function(root,factory){'use strict';const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.GoldyMemoryNotificationHttp=api})(globalThis,function(){
'use strict';const APP='memory',CATEGORY='memory.reminder.due';
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
function createHttpTransport({origin,approvedOrigin,getDeviceBinding,getCurrentUid,fetchImpl=globalThis.fetch,timeoutMs=12000}){
 const base=new URL(origin),approved=new URL(approvedOrigin);
 if(base.protocol!=='https:'||base.username||base.password||base.pathname!=='/'||base.search||base.hash||base.origin!==approved.origin||approved.pathname!=='/'||approved.search||approved.hash||approved.username||approved.password)throw Error('Approved notification gateway origin required');
 if(typeof getDeviceBinding!=='function'||typeof getCurrentUid!=='function'||typeof fetchImpl!=='function')throw Error('Device binding and current account required');
 async function binding(signal){
  const uid=getCurrentUid();if(!uid||signal?.aborted)throw Error('Current account required');
  const b=await getDeviceBinding({app:APP,category:CATEGORY,signal});
  if(signal?.aborted||getCurrentUid()!==uid)throw Error('Account changed');
  if(!b||b.uid!==uid||b.app!==APP||!id(b.deviceId)||!id(b.bindingId))return null;
  return {deviceId:b.deviceId,bindingId:b.bindingId};
 }
 async function post(path,token,body,signal){
  if(typeof token!=='string'||!token||signal?.aborted)throw Error('Verified token required');
  const uid=getCurrentUid();if(!uid)throw Error('Current account required');
  const controller=new AbortController(),abort=()=>controller.abort();
  signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(abort,timeoutMs);
  try{if(signal?.aborted)throw Error('Account changed');const res=await fetchImpl(base.origin+path,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+token},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});const result=await res.json();
   if(signal?.aborted||getCurrentUid()!==uid)throw Error('Account changed');
   if(!res.ok)throw Error('Notification gateway unavailable or conflict');return result;
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort)}
 }
 async function readiness({token,app,category,signal}){
  if(app!==APP||category!==CATEGORY)throw Error('Wrong app or category');
  const b=await binding(signal);if(!b)return {uid:getCurrentUid(),app:APP,category:CATEGORY,ready:false,deviceAuthorized:false};
  return post('/notifications/memory/readiness',token,{app:APP,category:CATEGORY,...b},signal);
 }
 async function apply({token,command,signal}){
  if(command?.app!==APP||command?.category!==CATEGORY||!['schedule','cancel'].includes(command.action))throw Error('Wrong app or category');
  // An explicit cancel can remove a schedule even after device revocation, without enabling push.
  const b=await binding(signal);if(command.action==='schedule'&&!b)throw Error('Current Memory device not bound');
  return post('/notifications/memory/reminder',token,{app:APP,category:CATEGORY,...(b||{}),command},signal);
 }
 return Object.freeze({readiness,apply});
}
return Object.freeze({createHttpTransport});
});
