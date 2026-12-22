// Independently gated Drive linking allows consent verification before enabling ChatGPT MCP.
import {createDriveLinkFlow} from './drive-oauth-link.mjs';
import {createDriveGrantStore,driveEncryptionKey} from './drive-grants.mjs';
import {inspectDriveClient} from './drive-client-config.mjs';
const project='goldy-apps-account';
const origin='https://goldy-apps-mcp.onrender.com';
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
