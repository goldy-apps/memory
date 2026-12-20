// Independent Gmail linking runtime. Reuses the existing Goldy Account project,
// Google OAuth web client and Render service; adds no new service or billing.
import {createPrivateKey} from 'node:crypto';
import {createMailGrantStore,mailEncryptionKey} from './mail-grants.mjs';
import {createMailLinkFlow,MAIL_CALLBACK_PATH} from './mail-oauth.mjs';

const project='goldy-apps-account';
const origin='https://goldy-apps-mcp.onrender.com';
const clientIdPattern=/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;

// Inspect only format/required fields; never log or return credential values.
export function inspectMailServiceAccount(env){
 const raw=String(env.GOLDY_MAIL_SERVICE_ACCOUNT_JSON||env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON||'').trim();
 if(!raw)return {issue:'missing'};
 const parse=value=>{try{return JSON.parse(value)}catch{return null}};
 let key=parse(raw);
 if(typeof key==='string')key=parse(key);
 if(!key&&/^[A-Za-z0-9+/_=-]+$/.test(raw)){
  try{key=parse(Buffer.from(raw,'base64').toString('utf8'))}catch{}
 }
 if(typeof key==='string')key=parse(key);
 if(!key||typeof key!=='object'||Array.isArray(key))return {issue:'invalid_json'};
 if(key.type!=='service_account')return {issue:'not_service_account'};
 if(key.project_id!==project)return {issue:'project_mismatch'};
 if(typeof key.client_email!=='string'||!key.client_email.trim())return {issue:'missing_client_email'};
 if(typeof key.private_key!=='string'||!key.private_key.trim())return {issue:'missing_private_key'};
 // Accept escaped PEM newlines only after matching the expected project and identity fields.
 const private_key=key.private_key.replace(/\\n/g,'\n');
 try{createPrivateKey(private_key)}catch{return {issue:'invalid_private_key'};}
 return {issue:'none',key:{...key,private_key}};
}
export function mailRuntimeStatus(env){
 const clientId=String(env.GOOGLE_CLIENT_ID||'').trim(),credential=inspectMailServiceAccount(env);
 return {
  serviceAccount:Boolean(String(env.GOLDY_MAIL_SERVICE_ACCOUNT_JSON||env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON||'').trim()),
  serviceAccountValid:credential.issue==='none',
  serviceAccountIssue:credential.issue,
  clientId:clientIdPattern.test(clientId),
  clientSecret:Boolean(String(env.GOOGLE_CLIENT_SECRET||'').trim()),
  firebaseProject:env.GOLDY_FIREBASE_PROJECT===project,
  encryptionKey:Boolean(String(env.GOLDY_MAIL_TOKEN_ENCRYPTION_KEY||env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY||'').trim()),
  redirectUri:origin+MAIL_CALLBACK_PATH
 };
}
export function mailConfig(env){
 const credential=inspectMailServiceAccount(env);
 if(credential.issue!=='none')throw Error('Gmail service account invalid: '+credential.issue);
 const status=mailRuntimeStatus(env);
 const missing=Object.entries(status).filter(([k,v])=>typeof v==='boolean'&&!v).map(([k])=>k);
 if(missing.length)throw Error('Gmail linking configuration incomplete: '+missing.join(','));
 const encryptionKey=mailEncryptionKey({
  dedicated:env.GOLDY_MAIL_TOKEN_ENCRYPTION_KEY,
  driveFallback:env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY,
  serviceAccountJson:env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON||env.GOLDY_MAIL_SERVICE_ACCOUNT_JSON
 });
 return {key:credential.key,clientId:String(env.GOOGLE_CLIENT_ID).trim(),clientSecret:String(env.GOOGLE_CLIENT_SECRET).trim(),origin,encryptionKey};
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
