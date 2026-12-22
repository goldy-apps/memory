// Candidate runtime: existing Goldy Account project only. No provisioning or billing changes.
import {createDriveGrantStore,driveEncryptionKey} from './drive-grants.mjs';
import {inspectDriveClient} from './drive-client-config.mjs';
import {resolveGoldyServiceAccount} from './drive-link-runtime.mjs';
import {createDriveLinkFlow} from './drive-oauth-link.mjs';
import {createGrantStore} from './firestore-grants.mjs';
import {createConsentFlow,createConsentStore} from './oauth-consent.mjs';
import {createOAuthProtocol} from './oauth-protocol.mjs';
import {createOAuthHttp} from './oauth-http.mjs';
const project='goldy-apps-account',origin='https://goldy-apps-mcp.onrender.com',resource=origin+'/mcp';
const required=['GOLDY_ALLOWED_UID','GOLDY_OAUTH_CLIENT_ID','GOLDY_OAUTH_REDIRECT_URIS'];
export function runtimeConfig(env){
 // Explicit release lock separate from staging configuration.
 const pilot=env.GOLDY_OAUTH_PILOT_ENABLED==='true'&&env.GOLDY_OAUTH_INTEGRATION_VERIFIED!=='true'&&env.GOLDY_OAUTH_ENABLED!=='true';
 if(!pilot&&(env.GOLDY_OAUTH_ENABLED!=='true'||env.GOLDY_OAUTH_INTEGRATION_VERIFIED!=='true'))return null;
 if(env.GOLDY_FIREBASE_PROJECT!==project||env.RENDER_EXTERNAL_URL!==origin||required.some(k=>typeof env[k]!=='string'||!env[k].trim()))throw Error('OAuth configuration incomplete');
 const credential=resolveGoldyServiceAccount(env);if(credential.issue!=='none')throw Error('OAuth service account invalid');
 const key=credential.key;let uris;
 try{uris=JSON.parse(env.GOLDY_OAUTH_REDIRECT_URIS)}catch{throw Error('OAuth configuration invalid')}
 if(key.project_id!==project||key.type!=='service_account'||typeof key.client_email!=='string'||typeof key.private_key!=='string'||
    !Array.isArray(uris)||!uris.length||uris.some(x=>{try{const u=new URL(x);return u.protocol!=='https:'||!!u.hash||!!u.username||!!u.password}catch{return true}}))throw Error('OAuth configuration invalid');
 const driveLinkEnabled=env.GOLDY_DRIVE_LINK_ENABLED==='true',driveClient=inspectDriveClient(env);
 if(driveLinkEnabled&&(driveClient.issue!=='none'||env.GOLDY_DRIVE_REDIRECT_URI!==origin+'/drive/oauth/callback'))throw Error('Drive OAuth callback configuration incomplete');
 const issuerIdentification=env.GOLDY_OAUTH_ISSUER_IDENTIFICATION==='true';
 if(issuerIdentification&&(!uris.includes('https://chatgpt.com/connector_platform_oauth_redirect')||uris.some(u=>u!=='https://chatgpt.com/connector_platform_oauth_redirect')))throw Error('OAuth stable callback configuration incomplete');
 return {project,origin,resource,pilot,allowedUid:env.GOLDY_ALLOWED_UID,client:{id:env.GOLDY_OAUTH_CLIENT_ID,redirectUris:uris,issuerIdentification},key,driveKey:driveEncryptionKey(env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY),driveLink:driveLinkEnabled?driveClient:null};
}
export function makeRuntime({config,auth,db}){
 const {allowedUid,client,origin,resource}=config;
 const drive=createDriveGrantStore(db,config.driveKey);
 const owner=uid=>{if(uid!==allowedUid)throw Error('Goldy Account does not match the authorized account.');return uid};
 const verifyIdentity=async idToken=>{
  const claims=await auth.verifyIdToken(idToken,true);
  if(claims.uid!==allowedUid||claims.email_verified!==true||claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project)return null;
  const user=await auth.getUser(claims.uid);
  return {uid:user.uid,emailVerified:user.emailVerified,disabled:user.disabled};
 };
 const active=async()=>{
  const u=await auth.getUser(allowedUid);return u.uid===allowedUid&&u.emailVerified===true&&u.disabled!==true;
 };
 const store=createGrantStore(db),consent=createConsentFlow({store:createConsentStore(db),origin,allowedUid,verifyIdentity});
 const protocol=createOAuthProtocol({issuer:origin,resource,client,store,verifyConsent:(r,c)=>consent.verify(r,c)});
 const http=createOAuthHttp({protocol,consent,origin,verifyRevocationIdentity:async req=>{
  // A client-provided UID or a known refresh token is not proof of account ownership.
  const m=String(req.headers?.authorization||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);
  if(!m)return null;
  try{
   const user=await verifyIdentity(m[1]);
   return user?.uid===allowedUid&&user.emailVerified===true&&user.disabled!==true?user.uid:null;
  }catch{return null}
 }});
 const driveLink=config.driveLink?createDriveLinkFlow({db,origin,allowSystemRoot:config.pilot===true,clientId:config.driveLink.clientId,clientSecret:config.driveLink.clientSecret,verifyIdentity,getGrant:uid=>drive.get(owner(uid)),saveGrant:(uid,grant)=>drive.save(owner(uid),grant,{preserveBinding:true}),savePending:(uid,grant)=>drive.savePending(owner(uid),grant),activatePending:(uid,grant,root)=>drive.activatePending(owner(uid),grant,root)}):null;
 return {http,driveLink,pilot:config.pilot===true,
  getDriveGrant:uid=>drive.get(owner(uid)),
  saveDriveGrant:(uid,grant,options)=>drive.save(owner(uid),grant,options),
  revokeDriveGrant:uid=>drive.revoke(owner(uid)),
  resourceMetadata:origin+'/.well-known/oauth-protected-resource/mcp',async authenticate(header){
  const m=String(header||'').match(/^Bearer ([A-Za-z0-9_-]{43})$/);
  if(!m)return null;
  const grant=await protocol.authenticate(m[1],allowedUid);
  if(!grant||!await active())return null;
  return grant;
 }};
}
export async function initializeOAuth(env){
 const config=runtimeConfig(env);if(!config)return null;
 const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')]);
 const app=initializeApp({projectId:project,credential:cert(config.key)},'goldy-mcp-oauth');
 return makeRuntime({config,auth:getAuth(app),db:getFirestore(app)});
}
