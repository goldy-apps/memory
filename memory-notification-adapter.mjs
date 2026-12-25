// Existing approved pilot gateway unchanged. The phone OS is the only master
// notification control; there are no APP category preference controls.
const APPROVED_NOTIFICATION_ORIGIN="https://goldy-notifications-374148900270.asia-southeast1.run.app";
const RELEASE='/common-code/notifications/releases/20261225-1924/';
const CATEGORY='memory.reminder.due',MAX_GATE_AGE=120000;
const currentUser=()=>{const u=window.GoldyAccount?.state?.();return u?.emailVerified===true?u:null};
const user=async()=>{const a=await window.GoldyAccount?.whenReady?.();return a?.ready&&a.user?.emailVerified?a.user:null};
const lang=()=>window.GoldyOnboarding?.profile?.getLanguage?.()||(/^en/i.test(document.documentElement.lang)?'en':'zh');
let pending=null;
export function exactOrigin(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null}catch{return null}}
const bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export function subscriptionCompatibility(sub,publicKey){
 if(!sub)return 'compatible';
 try{if(typeof publicKey!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(publicKey)||!sub.options?.applicationServerKey)return 'unknown';const expected=bytes(publicKey),actual=new Uint8Array(sub.options.applicationServerKey);return expected.length===actual.length&&expected.every((x,i)=>x===actual[i])?'compatible':'incompatible'}catch{return 'unknown'}
}
export async function createMemoryNotificationIntegration(approvedOrigin=APPROVED_NOTIFICATION_ORIGIN,{loadDevice=()=>import(RELEASE+'goldy-notification-device.mjs'),fetchImpl=globalThis.fetch,clock=Date.now}={}){
 const origin=exactOrigin(approvedOrigin);if(!origin)return null;
 const devices=await loadDevice();
 let gateUid=null,gateAt=0,compat='unknown',prepared=false,epoch=0,refreshing=null,enabling=null;
 const admitted=()=>!!gateUid&&currentUser()?.uid===gateUid&&clock()-gateAt>=0&&clock()-gateAt<MAX_GATE_AGE;
 const deviceAdmitted=()=>admitted()&&compat==='compatible'&&prepared;
 const getRegistration=()=>navigator.serviceWorker.getRegistration('/memory/');
 function stateChanged(){window.dispatchEvent(new Event('goldy:memory-notification-state'))}
 async function request(path,token,method='GET',body){
  // No category preference API use. Before admission, only the verified UID's
  // read-only config can run; device registration is explicit and pilot-gated.
  if(!token||!currentUser()||(path!=='/notifications/config?app=memory'&&!deviceAdmitted())||!['/notifications/config?app=memory','/notifications/devices'].includes(path))return {status:503};
  const uid=currentUser().uid,g=epoch,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{const r=await fetchImpl(origin+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});const json=await r.json().catch(()=>({}));if(currentUser()?.uid!==uid||g!==epoch)return {status:409};return {...json,status:r.status}}catch{return {status:503}}finally{clearTimeout(timer)}
 }
 const transport={config:(t,app)=>app==='memory'?request('/notifications/config?app=memory',t):Promise.resolve({status:400}),register:(t,b)=>request('/notifications/devices',t,'POST',b)};
 const device=devices.createDeviceClient({app:'memory',getUser:user,transport,getRegistration,lang,deviceId:async(app,uid)=>{if(app!=='memory'||currentUser()?.uid!==uid||!deviceAdmitted())throw Error('Account or pilot changed');const k='goldy.notification.device.v1.'+app+'.'+uid;let id=localStorage.getItem(k);if(!id){id=crypto.randomUUID();localStorage.setItem(k,id)}return id}});
 function deviceStatus(){const d=device.status(),allowed=deviceAdmitted();return {available:allowed&&d.available===true,permission:d.permission||'unavailable',registered:allowed&&d.registered===true,admitted:admitted(),compatible:compat,prepared,working:!!enabling}}
 function resetGate(){gateUid=null;gateAt=0;compat='unknown';prepared=false;stateChanged()}
 async function refresh(g){
  try{await device.reconcile()}catch{} // clears stale local owner only; never unsubscribe legacy wake.
  const a=await user();if(g!==epoch||!a)return;
  try{const token=await a.getIdToken();if(g!==epoch||currentUser()?.uid!==a.uid)return;const r=await transport.config(token,'memory');if(g!==epoch||currentUser()?.uid!==a.uid)return;
   if(r.status!==200||r.ready!==true||!Array.isArray(r.categories)||!r.categories.includes(CATEGORY))return;
   gateUid=a.uid;gateAt=clock();
   const reg=await getRegistration();
   if(g!==epoch||currentUser()?.uid!==a.uid||reg?.scope!==new URL('/memory/',location.origin).href||!reg.active||!reg.pushManager||!/^[A-Za-z0-9_-]{87}$/.test(r.publicKey||''))return;
   const sub=await reg.pushManager.getSubscription();if(g!==epoch||currentUser()?.uid!==a.uid)return;
   compat=subscriptionCompatibility(sub,r.publicKey);
   if(compat==='compatible'&&typeof device.prepare==='function'){await device.prepare();if(g!==epoch||currentUser()?.uid!==a.uid)return;prepared=device.status().available===true}
  }catch{}
 }
 function startRefresh(force=false){
  if(enabling&&!force)return enabling.then(()=>deviceStatus(),()=>deviceStatus());
  if(refreshing&&!force)return refreshing;
  const g=++epoch;resetGate();const p=refresh(g).finally(()=>{if(g===epoch){refreshing=null;stateChanged()}});refreshing=p;return p;
 }
 // Read-only preparation when the existing reminder editor opens.
 async function prepareReminderAuthorization(){if(!deviceAdmitted())await startRefresh();return deviceStatus()}
 // Direct user action only; never await anything before the shared enable call.
 // Suppress focus/visibility refresh during the OS sheet, but invalidate on a
 // genuine verified account change. Already registered devices need no action.
 function authorizeDevice(){
  const d=deviceStatus();if(!d.available||d.registered||d.permission==='denied'||enabling)return Promise.reject(Error('notification_not_live_for_this_device'));
  const g=epoch;let result;try{result=device.enable()}catch(e){return Promise.reject(e)}
  const p=Promise.resolve(result).then(r=>{if(g!==epoch||!deviceAdmitted()||device.status().registered!==true)throw Error('device_register_unconfirmed');return r}).finally(()=>{if(enabling===p)enabling=null;if(g===epoch)stateChanged()});
  enabling=p;stateChanged();return p;
 }
 const authWake=()=>{if(enabling&&currentUser()?.uid===gateUid)return;void startRefresh(true)};
 const wake=()=>{if(!enabling)void startRefresh()};
 window.addEventListener('goldy:account-state',authWake);window.addEventListener('goldy:account-settled',authWake);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
 void startRefresh();
 return Object.freeze({backendOrigin:origin,approvedOrigin:origin,device,
  deviceStatus,prepareReminderAuthorization,authorizeDevice,
  currentBinding:async()=>{const uid=currentUser()?.uid;if(!deviceAdmitted())return null;const b=await device.binding();return deviceAdmitted()&&currentUser()?.uid===uid?b:null}
 });
}
async function initialize(){if(window.GoldyMemoryNotificationIntegration||pending)return pending;if(!exactOrigin(APPROVED_NOTIFICATION_ORIGIN))return null;pending=createMemoryNotificationIntegration().then(integration=>{if(integration){window.GoldyMemoryNotificationIntegration=integration;window.dispatchEvent(new Event('goldy:memory-notifications-ready'))}return integration}).catch(()=>null).finally(()=>{pending=null});return pending}
if(typeof window!=='undefined'){window.addEventListener('goldy:account-settled',()=>{void initialize()});void initialize()}
