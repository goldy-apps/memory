/* Candidate adapter; not loaded by the production page until backend + scheduler are verified. */
(function(g){'use strict';
const API='https://goldy-apps-launch.onrender.com/memory/reminders';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
async function readiness(){
 try{
  const response=await fetch(API+'/health',{method:'GET',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(10000)});
  const data=await response.json().catch(()=>({}));
  return {ready:response.ok&&data.app==='memory'&&data.ready===true&&data.persistent===true&&data.scheduler===true};
 }catch{return {ready:false}}
}

async function request(action,id,options={}){
 if(!validId(id))throw Error('invalid reminder id');
 const account=await g.GoldyAccount?.whenReady?.();
 const user=account?.user;
 if(!account?.ready||!user?.emailVerified)throw Error('verified Goldy Account required');
 const uid=user.uid,token=await user.getIdToken();
 if(g.GoldyAccount.state()?.uid!==uid)throw Error('account changed');
 const response=await fetch(API,{method:'POST',credentials:'omit',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({app:'memory',idToken:token,action,id,...options}),signal:AbortSignal.timeout(20000)});
 const result=await response.json().catch(()=>({}));
 if(g.GoldyAccount.state()?.uid!==uid)throw Error('account changed');
 if(!response.ok||result.app!=='memory'||result.id!==id)throw Error(result.error||'reminder service unavailable');
 return result;
}
async function schedule(id,at,frequency='none'){
 const config=typeof frequency==='string'?{repeat:frequency}:frequency;
 if(!Number.isSafeInteger(at)||at<=Date.now()||!config||!['none','daily','weekly','monthly','yearly'].includes(config.repeat))throw Error('future reminder and valid frequency required');
 const interval=config.interval??1,endAt=config.endAt??null,timeZone=config.timeZone||Intl.DateTimeFormat().resolvedOptions().timeZone;
 if(!Number.isSafeInteger(interval)||interval<1||interval>30||(endAt!==null&&(!Number.isSafeInteger(endAt)||endAt<at))||(config.repeat==='none'&&(interval!==1||endAt!==null)))throw Error('invalid frequency');
 if(!('Notification'in g)||Notification.permission!=='granted')throw Error('notification permission required');
 if(!(await readiness()).ready)throw Error('reminder service not ready');
 const r=await request('schedule',id,{at,repeat:config.repeat,interval,timeZone,endAt});
 if(r.state!=='scheduled'||r.at!==at||r.repeat!==config.repeat||r.interval!==interval||r.timeZone!==timeZone||r.endAt!==endAt)throw Error('schedule not confirmed');
 return r;
}
async function cancel(id){const r=await request('cancel',id);if(r.state!=='cancelled')throw Error('cancellation not confirmed');return r}
g.GoldyMemoryPush=Object.freeze({readiness,schedule,cancel,status:id=>request('status',id)});
})(window);
