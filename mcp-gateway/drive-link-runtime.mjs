// Independently gated Drive linking allows consent verification before enabling ChatGPT MCP.
import {createDriveLinkFlow} from './drive-oauth-link.mjs';
import {createDriveGrantStore,driveEncryptionKey} from './drive-grants.mjs';
import {inspectDriveClient} from './drive-client-config.mjs';
import {createPrivateKey} from 'node:crypto';
const project='goldy-apps-account';
const origin='https://goldy-apps-mcp.onrender.com';
// Safe private operator diagnostics: only fixed reason codes, never values,
// token text, account identity, stack traces or exception messages.
export function driveLinkDiagnosticCodes(env){
 const codes=[];
 if(env.GOLDY_DRIVE_LINK_ENABLED!=='true')codes.push('link_disabled');
 if(env.GOLDY_FIREBASE_PROJECT!==project)codes.push('firebase_project_mismatch');
 if(env.RENDER_EXTERNAL_URL!==origin)codes.push('render_origin_mismatch');
 if(!env.GOLDY_ALLOWED_UID?.trim())codes.push('owner_uid_missing');
 if(env.GOLDY_DRIVE_REDIRECT_URI!==origin+'/drive/oauth/callback')codes.push('callback_mismatch');
 let key;
 try{key=JSON.parse(env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON)}catch{codes.push('service_account_json_invalid')}
 if(key!==undefined){
  if(key?.project_id!==project||key?.type!=='service_account'||typeof key.client_email!=='string'||typeof key.private_key!=='string')codes.push('service_account_fields_invalid');
  else try{createPrivateKey(key.private_key)}catch{codes.push('service_account_private_key_invalid')}
 }
 try{driveEncryptionKey(env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY)}catch{codes.push('drive_encryption_key_invalid')}
 if(inspectDriveClient(env).issue!=='none')codes.push('google_client_invalid');
 return codes;
}
export function driveLinkConfig(env){
 if(env.GOLDY_DRIVE_LINK_ENABLED!=='true')return null;
 const names=['GOLDY_ALLOWED_UID','GOLDY_OAUTH_SERVICE_ACCOUNT_JSON','GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY'];
 if(env.GOLDY_FIREBASE_PROJECT!==project||env.RENDER_EXTERNAL_URL!==origin||names.some(k=>!env[k]?.trim())||
  env.GOLDY_DRIVE_REDIRECT_URI!==origin+'/drive/oauth/callback')throw Error('Drive linking configuration incomplete');
 let key;
 try{key=JSON.parse(env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON)}catch{throw Error('Drive service account invalid')}
 if(key?.project_id!==project||key?.type!=='service_account'||typeof key.client_email!=='string'||typeof key.private_key!=='string')throw Error('Drive service account invalid');
 const client=inspectDriveClient(env);if(client.issue!=='none')throw Error('Drive client configuration: '+client.issue);
 return {key,uid:env.GOLDY_ALLOWED_UID,clientId:client.clientId,clientSecret:client.clientSecret,origin,encryptionKey:driveEncryptionKey(env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY)};
}
export async function initializeDriveLink(env){
 const config=driveLinkConfig(env);
 if(!config)return null;
 const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')]);
 const app=initializeApp({projectId:project,credential:cert(config.key)},'goldy-mcp-drive-link');
 const auth=getAuth(app),db=getFirestore(app);
 const store=createDriveGrantStore(db,config.encryptionKey);
 return createDriveLinkFlow({db,origin:config.origin,clientId:config.clientId,clientSecret:config.clientSecret,
  verifyIdentity:async idToken=>{
   const claims=await auth.verifyIdToken(idToken,true);
   if(claims.uid!==config.uid||claims.email_verified!==true||claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project)return null;
   const user=await auth.getUser(claims.uid);
   return user.uid===config.uid&&user.emailVerified===true&&user.disabled!==true?{uid:user.uid,emailVerified:true,disabled:false}:null;
  },
  getGrant:uid=>{if(uid!==config.uid)throw Error('Unauthorized UID');return store.get(uid)},
  saveGrant:(uid,grant)=>{if(uid!==config.uid)throw Error('Unauthorized UID');return store.save(uid,grant)}
 });
}
