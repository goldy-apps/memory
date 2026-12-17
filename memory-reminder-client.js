/* Candidate adapter; not loaded by the production page until backend + scheduler are verified. */
(function(g){'use strict';
const API='https://goldy-apps-launch.onrender.com/memory/reminders';
const validId=id=>typeof id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(id);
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
async function schedule(id,at,repeat='none'){
 if(!Number.isSafeInteger(at)||at<=Date.now()||repeat!=='none')throw Error('future one-time reminder required');
 if(!('Notification'in g)||Notification.permission!=='granted')throw Error('notification permission required');
 const r=await request('schedule',id,{at,repeat});
 if(r.state!=='scheduled'||r.at!==at)throw Error('schedule not confirmed');
 return r;
}
async function cancel(id){const r=await request('cancel',id);if(r.state!=='cancelled')throw Error('cancellation not confirmed');return r}
g.GoldyMemoryPush=Object.freeze({schedule,cancel,status:id=>request('status',id)});
})(window);
