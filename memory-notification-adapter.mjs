// Trial deployment candidate. Set only this constant to the approved, authenticated
// notification gateway HTTPS origin after server pilot gates and health are verified.
const APPROVED_NOTIFICATION_ORIGIN="https://goldy-notifications-374148900270.asia-southeast1.run.app"; // DOT: exact approved origin, blank = disabled
const RELEASE='/common-code/notifications/releases/20261225-1924/';
const CATEGORY='memory.reminder.due',MAX_GATE_AGE=120000;
const currentUser=()=>{const u=window.GoldyAccount?.state?.();return u?.emailVerified===true?u:null};
const user=async()=>{const a=await window.GoldyAccount?.whenReady?.();return a?.ready&&a.user?.emailVerified?a.user:null};
const lang=()=>window.GoldyOnboarding?.profile?.getLanguage?.()||(/^en/i.test(document.documentElement.lang)?'en':'zh');
let pending=null;
export function exactOrigin(value){try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&u.pathname==='/'&&!u.search&&!u.hash?u.origin:null}catch{return null}}
const b64bytes=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4)),c=>c.charCodeAt(0));
export function subscriptionCompatibility(sub,publicKey){
 if(!sub)return 'compatible';
 try{if(typeof publicKey!=='string'||!/^[A-Za-z0-9_-]{87}$/.test(publicKey)||!sub.options?.applicationServerKey)return 'unknown';const expected=b64bytes(publicKey),actual=new Uint8Array(sub.options.applicationServerKey);return expected.length===actual.length&&expected.every((x,i)=>x===actual[i])?'compatible':'incompatible'}catch{return 'unknown'}
}
export async function createMemoryNotificationIntegration(approvedOrigin=APPROVED_NOTIFICATION_ORIGIN,{loadShared=()=>Promise.all([import(RELEASE+'goldy-notification-settings.mjs'),import(RELEASE+'goldy-notification-device.mjs')]),fetchImpl=globalThis.fetch,clock=Date.now}={}){
 const origin=exactOrigin(approvedOrigin);if(!origin)return null;
 const [settings,devices]=await loadShared();
 if(!document.querySelector('link[data-memory-notification-css]')){const link=document.createElement('link');link.rel='stylesheet';link.href=RELEASE+'goldy-notifications.css';link.dataset.memoryNotificationCss='1';document.head.append(link)}
 let ui=null,outer=null,notice=null,live=new Set(),gateUid=null,gateAt=0,compat='unknown',prepared=false,epoch=0;
 const admitted=()=>!!gateUid&&currentUser()?.uid===gateUid&&clock()-gateAt>=0&&clock()-gateAt<MAX_GATE_AGE&&live.has(CATEGORY);
 const deviceAdmitted=()=>admitted()&&compat==='compatible'&&prepared;
 const categoryLive=id=>id===CATEGORY&&admitted();
 const getRegistration=()=>navigator.serviceWorker.getRegistration('/memory/');
 function gateStatus(){const z=lang()!=='en';if(!admitted())return z?'此账号的通知试点尚未启用或服务未就绪。':'Notification pilot is not enabled for this account or the service is not ready.';if(compat==='incompatible')return z?'原应用唤醒的设备订阅与新通知密钥不兼容，已保留原订阅；需管理员确认兼容方案。':'The existing app-open subscription uses a different notification key. It is preserved; an administrator must confirm compatibility.';if(compat!=='compatible'||!prepared)return z?'本设备通知服务或应用工作线程尚未确认。':'This device notification service or app worker has not been confirmed.';return ''}
 function redraw(){if(notice)notice.textContent=gateStatus();void ui?.render?.()}
 async function request(path,token,method='GET',body){
  // Only the account-specific config probe may run before admission. Do not
  // load/change prefs, register subscriptions or request permission for other users.
  if(!token||!currentUser()||(path!=='/notifications/config?app=memory'&&!admitted()))return {status:503};
  const uid=currentUser().uid,g=epoch,controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
  try{const r=await fetchImpl(origin+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)}),credentials:'omit',cache:'no-store',redirect:'error',signal:controller.signal});const json=await r.json().catch(()=>({}));if(currentUser()?.uid!==uid||g!==epoch)return {status:409};return {...json,status:r.status}}catch{return {status:503}}finally{clearTimeout(timer)}
 }
 const transport={get:t=>request('/notifications/preferences',t),put:(t,b)=>request('/notifications/preferences',t,'PUT',b),config:(t,app)=>app==='memory'?request('/notifications/config?app=memory',t):Promise.resolve({status:400}),register:(t,b)=>request('/notifications/devices',t,'POST',b)};
 const client=settings.createPreferenceClient({user,transport,onChange:redraw});
 const device=devices.createDeviceClient({app:'memory',getUser:user,transport,getRegistration,lang,deviceId:async(app,uid)=>{if(app!=='memory'||currentUser()?.uid!==uid||!deviceAdmitted())throw Error('Account or pilot changed');const k='goldy.notification.device.v1.'+app+'.'+uid;let id=localStorage.getItem(k);if(!id){id=crypto.randomUUID();localStorage.setItem(k,id)}return id}});
 const deviceStatus=()=>{const d=device.status();return deviceAdmitted()?d:{...d,available:false,registered:false}};
 // Guard synchronously before calling the shared permission request. The
 // subscription-key/worker preflight runs during refresh instead, preserving
 // the required iPhone direct user gesture. Never unsubscribe to change VAPID.
 function authorizeDevice(){if(!deviceAdmitted())return Promise.reject(Error('notification_not_live_for_this_device'));return device.enable()}
 function resetGate(){live=new Set();gateUid=null;gateAt=0;compat='unknown';prepared=false;client.clear();redraw()}
 async function refresh(){const g=++epoch;resetGate();const a=await user();
  if(g!==epoch)return;
  if(a){try{const token=await a.getIdToken();if(g!==epoch||currentUser()?.uid!==a.uid)return;const r=await transport.config(token,'memory');if(g!==epoch||currentUser()?.uid!==a.uid)return;if(r.status===200&&r.ready===true&&Array.isArray(r.categories)&&r.categories.includes(CATEGORY)){
      live=new Set([CATEGORY]);gateUid=a.uid;gateAt=clock();
      try{const reg=await getRegistration();if(reg?.scope===new URL('/memory/',location.origin).href&&reg.active&&reg.pushManager&&/^[A-Za-z0-9_-]{87}$/.test(r.publicKey||'')){const sub=await reg.pushManager.getSubscription();if(g!==epoch||currentUser()?.uid!==a.uid)return;compat=subscriptionCompatibility(sub,r.publicKey);if(compat==='compatible'&&typeof device.prepare==='function'){await device.prepare();if(g!==epoch||currentUser()?.uid!==a.uid)return;prepared=device.status().available===true}}}catch{}
    }}catch{}
  }
  if(g!==epoch)return;
  redraw();void device.reconcile().catch(()=>{});if(admitted())void client.load().catch(()=>{});
 }
 const wake=()=>{void refresh()};
 window.addEventListener('goldy:account-state',wake);window.addEventListener('goldy:account-settled',wake);window.addEventListener('focus',wake);document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
 void refresh();
 function unmountNotificationSettings(){if(ui){const old=ui;ui=null;outer=null;notice=null;old.destroy()}}
 return Object.freeze({backendOrigin:origin,approvedOrigin:origin,client,device,
  deviceStatus,authorizeDevice,categoryLive,
  // The HTTP reminder adapter uses only this live current-account binding;
  // no arbitrary or historic device ID and no fallback to any other APP.
  currentBinding:async()=>deviceAdmitted()?device.binding():null,
  mountNotificationSettings(host,options){if(ui&&outer===host){redraw();return ui}unmountNotificationSettings();outer=host;notice=document.createElement('p');notice.className='mt-meta';notice.setAttribute('role','status');notice.textContent=gateStatus();const inner=document.createElement('div');host.replaceChildren(notice,inner);ui=settings.mountNotificationSettings(inner,{...options,client,app:'memory',brands:window.GoldyBrandRegistry,lang,deviceStatus,authorizeDevice,categoryLive});return ui},
  unmountNotificationSettings});
}
async function initialize(){if(window.GoldyMemoryNotificationIntegration||pending)return pending;if(!exactOrigin(APPROVED_NOTIFICATION_ORIGIN))return null;pending=createMemoryNotificationIntegration().then(integration=>{if(integration){window.GoldyMemoryNotificationIntegration=integration;window.dispatchEvent(new Event('goldy:memory-notifications-ready'))}return integration}).catch(()=>null).finally(()=>{pending=null});return pending}
if(typeof window!=='undefined'){window.addEventListener('goldy:account-settled',()=>{void initialize()});void initialize()}
