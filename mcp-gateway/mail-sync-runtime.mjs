import {inspectMailServiceAccount,initializeMail} from './mail-runtime.mjs';
import {initializeQQ,initializeAli} from './qq-runtime.mjs';
import {createSync} from './mail-sync.mjs';
import {getApps,initializeApp,cert} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {getMessaging} from 'firebase-admin/messaging';
import {createMailGrantStore,mailEncryptionKey} from './mail-grants.mjs';
import {createQQGrantStore} from './qq-mail.mjs';
export async function initializeMailSync(env,{mailLink,qqMail,aliMail,worker=false}={}){
 if(env.GOLDY_MAIL_BACKGROUND_ENABLED!=='true')return null;
 const {key}=inspectMailServiceAccount(env);if(!key||env.GOLDY_FIREBASE_PROJECT!=='goldy-apps-account')throw Error('sync_configuration');
 const app=getApps().find(x=>x.name==='goldy-mail-sync')||initializeApp({projectId:'goldy-apps-account',credential:cert(key)},'goldy-mail-sync');
 const auth=getAuth(app),db=getFirestore(app);
 if(worker){try{mailLink=await initializeMail(env)}catch{}try{qqMail=await initializeQQ(env)}catch{}if(env.GOLDY_ALI_BACKGROUND_ENABLED==='true')try{aliMail=await initializeAli(env)}catch{}}
 let gmailStore,qqStore,aliStore;
 if(mailLink)gmailStore=createMailGrantStore(db,mailEncryptionKey({dedicated:env.GOLDY_MAIL_TOKEN_ENCRYPTION_KEY,driveFallback:env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY,serviceAccountJson:env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON||env.GOLDY_MAIL_SERVICE_ACCOUNT_JSON}));
 if(qqMail)qqStore=createQQGrantStore(db,Buffer.from(env.GOLDY_QQ_ENCRYPTION_KEY,'hex'));
 if(aliMail&&env.GOLDY_ALI_BACKGROUND_ENABLED==='true')aliStore=createQQGrantStore(db,Buffer.from(env.GOLDY_ALI_ENCRYPTION_KEY,'hex'),'ali');
 const verified=async uid=>{const u=await auth.getUser(uid);return u.emailVerified&&!u.disabled};
 const active=async(uid,p)=>{
  if(!await verified(uid))return false;
  // A transient provider configuration problem must not disable a valid subscription.
  if(p==='gmail'){if(!gmailStore)throw Error('gmail_unavailable');return (await gmailStore.get(uid)).status==='active'}
  const mailStore=p==='ali'?aliStore:qqStore;
  if(!mailStore)throw Error('mail_provider_unavailable');
  const allowed=env.GOLDY_QQ_TEST_UID||env.GOLDY_ALLOWED_UID;
  const email=String(env.GOLDY_QQ_TEST_EMAIL||'').trim().toLowerCase();
  if(allowed&&uid!==allowed)return false;
  if(email&&(await auth.getUser(uid)).email?.toLowerCase()!==email)return false;
  return Boolean(await mailStore.get(uid));
 };
 const config=(()=>{try{
  const c=JSON.parse(env.GOLDY_MAIL_FCM_WEB_CONFIG||'{}'),v=String(env.GOLDY_MAIL_FCM_VAPID_PUBLIC_KEY||'');
  if(c.projectId!=='goldy-apps-account'||!c.apiKey||!c.appId||!c.messagingSenderId||!/^[-_A-Za-z0-9]{87}$/.test(v))return null;
  return {firebase:{projectId:c.projectId,apiKey:c.apiKey,appId:c.appId,messagingSenderId:c.messagingSenderId},vapidKey:v};
 }catch{return null}})();
 const poll=createSync({db,active,verify:async bearer=>{
  try{const m=String(bearer||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);if(!m)return null;const c=await auth.verifyIdToken(m[1],true);return c.aud==='goldy-apps-account'&&c.email_verified&&await verified(c.uid)?c.uid:null}catch{return null}
 },increment:(uid,p,cursor)=>p==='gmail'?mailLink.increment(uid,cursor):p==='ali'?aliMail.increment(uid,cursor):qqMail.increment(uid,cursor),
 notify:async(token,x)=>{
  if(!config)throw Error('push_configuration');
  await getMessaging(app).send({token,data:{kind:'goldy-mail',tag:x.tag,lang:x.lang,provider:x.provider},webpush:{headers:{TTL:'300'}}});
 }});
 return {...poll,publicConfig:config};
}
