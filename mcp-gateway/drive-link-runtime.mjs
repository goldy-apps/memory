// Independently gated Drive linking allows consent verification before enabling ChatGPT MCP.
import {createDriveLinkFlow} from './drive-oauth-link.mjs';
import {createDriveGrantStore,driveEncryptionKey} from './drive-grants.mjs';
import {inspectDriveClient} from './drive-client-config.mjs';
import {inspectMailServiceAccount} from './mail-runtime.mjs';
const project='goldy-apps-account';
const origin='https://goldy-apps-mcp.onrender.com';
// Reuse the same verified Goldy Account project credentials already configured
// for the unified backend. Never copy values, cross project boundaries, modify
// mail grants, or accept a different Firebase project.
export function resolveGoldyServiceAccount(env){
 const primary=inspectMailServiceAccount({GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON});
 if(primary.issue==='none')return {...primary,source:'oauth'};
 const existing=inspectMailServiceAccount({GOLDY_MAIL_SERVICE_ACCOUNT_JSON:env.GOLDY_MAIL_SERVICE_ACCOUNT_JSON});
 if(existing.issue==='none')return {...existing,source:'existing_mail'};
 return {issue:primary.issue,source:'none'};
}
// Fixed reason codes only, never values, identity, traces or exception messages.
export function driveLinkDiagnosticCodes(env){
 const codes=[];
 if(env.GOLDY_DRIVE_LINK_ENABLED!=='true')codes.push('link_disabled');
 if(env.GOLDY_FIREBASE_PROJECT!==project)codes.push('firebase_project_mismatch');
 if(env.RENDER_EXTERNAL_URL!==origin)codes.push('render_origin_mismatch');
 if(!env.GOLDY_ALLOWED_UID?.trim())codes.push('owner_uid_missing');
 if(env.GOLDY_DRIVE_REDIRECT_URI!==origin+'/drive/oauth/callback')codes.push('callback_mismatch');
 const account=resolveGoldyServiceAccount(env);
 if(account.issue!=='none')codes.push('service_account_'+account.issue);
 try{driveEncryptionKey(env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY)}catch{codes.push('drive_encryption_key_invalid')}
 if(inspectDriveClient(env).issue!=='none')codes.push('google_client_invalid');
 return codes;
}
export function driveLinkConfig(env){
 if(env.GOLDY_DRIVE_LINK_ENABLED!=='true')return null;
 const names=['GOLDY_ALLOWED_UID','GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY'];
 if(env.GOLDY_FIREBASE_PROJECT!==project||env.RENDER_EXTERNAL_URL!==origin||names.some(k=>!env[k]?.trim())||
  env.GOLDY_DRIVE_REDIRECT_URI!==origin+'/drive/oauth/callback')throw Error('Drive linking configuration incomplete');
 const credential=resolveGoldyServiceAccount(env);
 if(credential.issue!=='none')throw Error('Drive service account invalid');
 const key=credential.key;
 const client=inspectDriveClient(env);if(client.issue!=='none')throw Error('Drive client configuration: '+client.issue);
 return {key,multiuser:env.GOLDY_MEMORY_MULTIUSER_DRIVE_VERIFIED==='true',uid:env.GOLDY_ALLOWED_UID,clientId:client.clientId,clientSecret:client.clientSecret,origin,encryptionKey:driveEncryptionKey(env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY)};
}
export async function initializeDriveLink(env){
 const config=driveLinkConfig(env);
 if(!config)return null;
 const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')]);
 const app=initializeApp({projectId:project,credential:cert(config.key)},'goldy-mcp-drive-link');
 const auth=getAuth(app),db=getFirestore(app);
 const store=createDriveGrantStore(db,config.encryptionKey);
 return createDriveLinkFlow({db,origin:config.origin,allowSystemRoot:!config.multiuser,clientId:config.clientId,clientSecret:config.clientSecret,
  verifyIdentity:async idToken=>{
   const claims=await auth.verifyIdToken(idToken,true);
   if((!config.multiuser&&claims.uid!==config.uid)||claims.email_verified!==true||claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project)return null;
   const user=await auth.getUser(claims.uid);
   return (config.multiuser||user.uid===config.uid)&&user.emailVerified===true&&user.disabled!==true?{uid:user.uid,emailVerified:true,disabled:false}:null;
  },
  getGrant:uid=>{if(!config.multiuser&&uid!==config.uid)throw Error('Unauthorized UID');return store.get(uid)},
  saveGrant:(uid,grant)=>{if(!config.multiuser&&uid!==config.uid)throw Error('Unauthorized UID');return store.save(uid,grant,{preserveBinding:true})},
  savePending:(uid,grant)=>{if(!config.multiuser&&uid!==config.uid)throw Error('Unauthorized UID');return store.savePending(uid,grant)},
  activatePending:(uid,grant,root)=>{if(!config.multiuser&&uid!==config.uid)throw Error('Unauthorized UID');return store.activatePending(uid,grant,root)}
 });
}

