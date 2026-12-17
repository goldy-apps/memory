/* Candidate-only reminder state planner. No network, system authorization or notification side effects. */
(function(g){'use strict';
function makeReminderState(){
 const own=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
 const channels=['push','apple'];
 const freq=['none','daily','weekly','monthly','yearly'];
 function normalize(input){
  if(input==null)return null;
  const at=input.at,repeat=input.repeat||'none',interval=input.interval??1,endAt=input.endAt??null,timeZone=input.timeZone||'UTC';
  const selected=Array.isArray(input.channels)?channels.filter(c=>input.channels.includes(c)):input.method==='apple'?['apple']:input.method==='push'?['push']:[];
  if(!Number.isSafeInteger(at)||at<=0||!freq.includes(repeat)||!Number.isSafeInteger(interval)||interval<1||interval>30||!selected.length||(endAt!==null&&(!Number.isSafeInteger(endAt)||endAt<at))||(repeat==='none'&&(interval!==1||endAt!==null)))throw Error('Invalid reminder configuration');
  new Intl.DateTimeFormat('en',{timeZone});
  return {at,repeat,interval,endAt,timeZone,channels:selected};
 }
 const same=(a,b)=>!!a&&!!b&&a.at===b.at&&a.repeat===b.repeat&&a.interval===b.interval&&a.endAt===b.endAt&&a.timeZone===b.timeZone;
 const active=s=>s&&['scheduled','retrying','accepted','unknown','unverified','pending','cancel-pending','error'].includes(s.state);
 function plan(previous,desired,availability={},context={}){
  const old=previous?.config?normalize(previous.config):null,next=normalize(desired),steps=[],blocked=[],states=previous?.channels||{};
  for(const c of channels){
   const want=!!next?.channels.includes(c),had=!!old?.channels.includes(c),actual=states[c];
   const changed=!same(old,next)||(c==='apple'&&context.textChanged===true);
   if(want){
    if(had&&actual&&!changed&&['scheduled','retrying','accepted','unverified','pending'].includes(actual.state))continue;
    if(!availability[c]){blocked.push({channel:c,reason:'unavailable'});continue}
    if(c==='apple'&&next.repeat!=='none'&&!availability.appleRepeat){blocked.push({channel:c,reason:'repeat-unavailable'});continue}
    if(c==='apple'&&had&&(changed||active(actual))&&!availability.appleUpdate){blocked.push({channel:c,reason:'existing-apple-reminder-needs-manual-review'});continue}
    steps.push({channel:c,action:c==='apple'?(had?'update':'create'):'schedule',config:next});
   }else if(had||active(actual)){
    if(!availability[c]||(c==='apple'&&!availability.appleCancel)){blocked.push({channel:c,reason:'cancellation-unavailable'});continue}
    steps.push({channel:c,action:'cancel'});
   }
  }
  return {config:next,steps,blocked};
 }
 function apply(state,step,result){
  if(!channels.includes(step.channel))throw Error('Invalid reminder channel');
  const old=state?.channels||{},next={...old};
  const c=step.channel;
  if(c==='push'){
   if(step.action==='cancel'&&result?.state==='cancelled')next[c]={state:'cancelled'};
   else if(step.action==='schedule'&&result?.state==='scheduled'&&result.at===step.config.at&&typeof result.revision==='string'&&result.revision.length)next[c]={state:'scheduled',at:result.at,revision:result.revision};
   else next[c]={...old[c],state:'unknown'};
  }else{
   // Opening Shortcuts is not evidence of either write or deletion.
   next[c]={...old[c],state:step.action==='cancel'?'cancel-pending':'unverified',...(step.config?{at:step.config.at}:{})};
  }
  return {...state,channels:next};
 }
 function status(state,channel){
  const x=state?.channels?.[channel];
  if(!x)return 'not-configured';
  return x.state||'unknown';
 }
 return {normalize,plan,apply,status};
}
const api=Object.freeze(makeReminderState());if(typeof module!=='undefined'&&module.exports)module.exports=api;else g.GoldyMemoryReminderState=api;
})(typeof window!=='undefined'?window:globalThis);
