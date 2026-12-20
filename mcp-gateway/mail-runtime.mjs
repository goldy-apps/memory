// Independent Gmail linking runtime. Reuses the existing Goldy Account project,
// Google OAuth web client and Render service; adds no new service or billing.
import {createMailGrantStore,mailEncryptionKey} from './mail-grants.mjs';
import {createMailLinkFlow,MAIL_CALLBACK_PATH} from './mail-oauth.mjs';

const project='goldy-apps-account';
const origin='https://goldy-apps-mcp.onrender.com';
const clientIdPattern=/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;

export function mailRuntimeStatus(env){
 const clientId=String(env.GOOGLE_CLIENT_ID||'').trim();
 return {
  serviceAccount:Boolean(String(env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON||'').trim()),
  clientId:clientIdPattern.test(clientId),
  clientSecret:Boolean(String(env.GOOGLE_CLIENT_SECRET||'').trim()),
  firebaseProject:env.GOLDY_FIREBASE_PROJECT===project,
  encryptionKey:Boolean(String(env.GOLDY_MAIL_TOKEN_ENCRYPTION_KEY||env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY||'').trim()),
  redirectUri:origin+MAIL_CALLBACK_PATH
 };
}
export function mailConfig(env){
 const status=mailRuntimeStatus(env);
 const missing=Object.entries(status).filter(([k,v])=>typeof v==='boolean'&&!v).map(([k])=>k);
 if(missing.length)throw Error('Gmail linking configuration incomplete: '+missing.join(','));
 let key;
 try{key=JSON.parse(env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON)}catch{throw Error('Gmail service account invalid')}
 if(key?.project_id!==project||key?.type!=='service_account'||typeof key.client_email!=='string'||typeof key.private_key!=='string')throw Error('Gmail service account invalid');
 const encryptionKey=mailEncryptionKey({
  dedicated:env.GOLDY_MAIL_TOKEN_ENCRYPTION_KEY,
  driveFallback:env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY,
  serviceAccountJson:env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON
 });
 return {key,clientId:String(env.GOOGLE_CLIENT_ID).trim(),clientSecret:String(env.GOOGLE_CLIENT_SECRET).trim(),origin,encryptionKey};
}
export async function initializeMail(env){
 const config=mailConfig(env);
 const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')]);
 const existing=(await import('firebase-admin/app')).getApps().find(a=>a.name==='goldy-mcp-mail');
 const app=existing||initializeApp({projectId:project,credential:cert(config.key)},'goldy-mcp-mail');
 const auth=getAuth(app),db=getFirestore(app);
 const store=createMailGrantStore(db,config.encryptionKey);
 return createMailLinkFlow({
  db,store,origin:config.origin,clientId:config.clientId,clientSecret:config.clientSecret,
  verifyIdentity:async idToken=>{
   const claims=await auth.verifyIdToken(idToken,true);
   if(claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project)return null;
   if(claims.email_verified!==true)return null;
   const user=await auth.getUser(claims.uid);
   if(user.disabled===true||user.emailVerified!==true)return null;
   return {uid:user.uid,emailVerified:true,disabled:false};
  }
 });
}
