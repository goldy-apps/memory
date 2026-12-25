/* Candidate: Memory's explicit reminder intents. No network or notification permission is requested here.
   GoldyMemoryReminderTransport is deliberately external and unavailable until shared backend is verified. */
(function(root,factory){'use strict';const api=factory();if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.GoldyMemoryReminderPush=api})(globalThis,function(){
'use strict';
const APP='memory',CATEGORY='memory.reminder.due',METHOD='push';
const ID=/^[A-Za-z0-9_-]{1,128}$/,GEN=/^[A-Za-z0-9_-]{16,128}$/,REPEATS=new Set(['none','daily','weekly','monthly','yearly']);
const ownerOK=o=>typeof o==='string'&&o.startsWith('uid:')&&o.length>4;
const idOK=x=>typeof x==='string'&&ID.test(x);
const genOK=x=>typeof x==='string'&&GEN.test(x);
function zoneOK(z){if(typeof z!=='string'||z.length>100)return false;try{new Intl.DateTimeFormat('en',{timeZone:z});return true}catch{return false}}
function rule(r){return r?.method===METHOD&&r.category===CATEGORY&&genOK(r.pushGeneration)&&Number.isSafeInteger(r.at)&&r.at>0&&REPEATS.has(r.repeat)&&zoneOK(r.timeZone)?{at:r.at,repeat:r.repeat,timeZone:r.timeZone,interval:1,endAt:null,generation:r.pushGeneration}:null}
function makeReminder(at,repeat,timeZone,old,makeId=()=>crypto.randomUUID(),now=Date.now()){
 if(!Number.isSafeInteger(at)||at<=now||!REPEATS.has(repeat)||!zoneOK(timeZone))throw Error('future reminder and valid calendar rule required');
 const prior=rule(old),generation=prior&&prior.at===at&&prior.repeat===repeat&&prior.timeZone===timeZone?prior.generation:makeId();
 if(!genOK(generation))throw Error('invalid reminder generation');
 return {at,repeat,method:METHOD,category:CATEGORY,timeZone,pushGeneration:generation};
}
function active(note){return idOK(note?.id)&&!note._deleted&&!note.deleted&&!note.completedAt&&!note.reminder?.fired?rule(note.reminder):null}
const same=(a,b)=>!!a&&!!b&&a.generation===b.generation&&a.at===b.at&&a.repeat===b.repeat&&a.timeZone===b.timeZone;
// Sidecar writes share the existing note transaction. Missing list items are not deletion.
function reconcile(owner,prior,next,pending=[]){
 if(!ownerOK(owner)||!Array.isArray(pending)||pending.some(c=>!validCommand(c)))return pending;
 const old=new Map(prior.filter(n=>idOK(n?.id)).map(n=>[n.id,n]));
 const out=new Map(pending.map(c=>[c.recordId,c]));
 for(const n of next){if(!idOK(n?.id))continue;const p=old.get(n.id),before=active(p),after=active(n),known=rule(n.reminder),priorKnown=rule(p?.reminder),existing=out.get(n.id);
  let action,r;
  if(after){
   if(same(before,after))continue;
   // Same generation with different metadata is corrupted/conflicting, not a valid new schedule.
   if(before&&before.generation===after.generation)continue;
   action='schedule';r=after;
  }else{
   const explicitEnd=n._deleted===true||n.deleted===true||!!n.completedAt||n.reminder?.fired===true||Object.hasOwn(n,'reminder')&&(n.reminder===null||n.reminder&&n.reminder.method!==METHOD);
   if(!explicitEnd||(!before&&!known&&!priorKnown&&!existing))continue;
   r=known||before||priorKnown||(existing&&{generation:existing.generation});
   if(!r||!genOK(r.generation))continue;
   // A previously completed/deleted record with the same marker is not a repeated cancellation.
   if(p&&!before&&!existing&&(p._deleted===true||p.deleted===true||!!p.completedAt||p.reminder?.fired===true)&&priorKnown?.generation===r.generation)continue;
   action='cancel';
  }
  const commandId=action+':'+n.id+':'+r.generation;
  if(existing?.commandId===commandId)continue;
  const expectedGenerations=[...new Set([...(existing?.expectedGenerations||[]),...(existing?[existing.generation]:[]),...(before?[before.generation]:[]),...(priorKnown?[priorKnown.generation]:[]),r.generation].filter(genOK))];
  const cmd={app:APP,category:CATEGORY,action,recordId:n.id,generation:r.generation,commandId,expectedGenerations,allowAbsent:existing?.allowAbsent===true||(!before&&!priorKnown&&!existing)};
  if(action==='schedule')Object.assign(cmd,{at:r.at,repeat:r.repeat,timeZone:r.timeZone,interval:1,endAt:null});
  out.set(n.id,cmd);
 }
 return [...out.values()];
}
function validCommand(c){
 if(!c||c.app!==APP||c.category!==CATEGORY||!['schedule','cancel'].includes(c.action)||!idOK(c.recordId)||!genOK(c.generation)||c.commandId!==c.action+':'+c.recordId+':'+c.generation||typeof c.allowAbsent!=='boolean'||!Array.isArray(c.expectedGenerations)||!c.expectedGenerations.length||c.expectedGenerations.length>50||!c.expectedGenerations.every(genOK))return false;
 return c.action==='cancel'||Number.isSafeInteger(c.at)&&c.at>0&&REPEATS.has(c.repeat)&&zoneOK(c.timeZone)&&c.interval===1&&c.endAt===null;
}
function transportCommand(c){if(!validCommand(c))throw Error('invalid pending reminder');const value={app:APP,category:CATEGORY,action:c.action,recordId:c.recordId,generation:c.generation,commandId:c.commandId,expectedGenerations:[...new Set(c.expectedGenerations)],allowAbsent:c.allowAbsent};if(c.action==='schedule')Object.assign(value,{at:c.at,repeat:c.repeat,timeZone:c.timeZone,interval:1,endAt:null});return value}
function allowed(s,uid){return s?.uid===uid&&s.app===APP&&s.category===CATEGORY&&s.ready===true&&s.persistent===true&&s.scheduler===true&&s.categoryLive===true&&s.categoryEnabled===true&&s.deviceAuthorized===true}
function matchingReceipt(c,r,uid){return r?.uid===uid&&r.app===APP&&r.category===CATEGORY&&r.commandId===c.commandId&&r.recordId===c.recordId&&r.generation===c.generation&&(
 c.action==='cancel'?r.state==='cancelled':r.state==='scheduled'&&r.at===c.at&&r.repeat===c.repeat&&r.timeZone===c.timeZone)}
function makeClient({store,getUser,getTransport,permission,online=()=>true,now=Date.now}){
 const busy=new Map();
 const identity=(owner,signal)=>{const u=getUser();if(signal?.aborted||!ownerOK(owner)||u?.emailVerified!==true||owner!=='uid:'+u.uid)throw Error('verified current account required');return u};
 async function canSchedule(owner,signal){try{const u=identity(owner,signal),t=getTransport();if(!t||typeof t.readiness!=='function'||permission()!=='granted'||!online())return false;const token=await u.getIdToken(),uid=u.uid;identity(owner,signal);const s=await t.readiness({token,app:APP,category:CATEGORY,signal});identity(owner,signal);return allowed(s,uid)&&permission()==='granted'}catch{return false}}
 async function work(owner,signal){
  try{identity(owner,signal);const t=getTransport();if(!t||typeof t.apply!=='function'||!online())return {state:'unavailable'};
   // Read latest owner sidecar each time: a simultaneous edit may supersede an in-flight command.
   let sent=0;
   for(let i=0;i<200;i++){
    const list=await store.pendingNotificationIntents(owner,signal);identity(owner,signal);if(!Array.isArray(list)||list.some(x=>!validCommand(x)))return {state:'pending-invalid',sent};if(!list.length)return {state:'settled',sent};
    // Cancellations need no permission to remove future scheduled work. Avoid blocking them behind disabled schedules.
    const c=list.find(v=>v.action==='cancel')||list.find(v=>v.action==='schedule'&&(v.at>now()||v.repeat!=='none'));
    if(!c)return {state:'past-pending',sent};
    if(c.action==='schedule'&&!await canSchedule(owner,signal))return {state:'pending-authorization',sent};
    const u=identity(owner,signal),token=await u.getIdToken(),uid=u.uid;identity(owner,signal);
    const r=await t.apply({token,command:transportCommand(c),signal});identity(owner,signal);
    if(!matchingReceipt(c,r,uid))return {state:'pending-receipt',sent};
    await store.ackNotificationIntent(owner,c.commandId,signal);identity(owner,signal);sent++;
   }
   return {state:'pending',sent};
  }catch{return {state:'pending'}}
 }
 function flush(owner,signal){const old=busy.get(owner);if(old&&old.signal===signal)return old.promise;const entry={signal,promise:null};entry.promise=work(owner,signal).finally(()=>{if(busy.get(owner)===entry)busy.delete(owner)});busy.set(owner,entry);return entry.promise}
 return {canSchedule,flush};
}
return Object.freeze({APP,CATEGORY,METHOD,rule,makeReminder,active,reconcile,validCommand,transportCommand,allowed,matchingReceipt,makeClient});
});
