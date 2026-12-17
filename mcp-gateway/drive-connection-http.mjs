import {createDriveGrantStore,createDriveConnection} from './drive-account-grants.mjs';
import {readJsonBody} from './request-utils.mjs';
import {makeScopedData,makeProvisionLock} from './scoped-drive-data.mjs';
import {APP_ROOTS} from './app-drive-roots.mjs';
const origin='https://goldy-apps.github.io',project='goldy-apps-account',prefix='/api/drive/connection/';
const actions=new Set(['start','finish','status','disconnect']);
const dataPrefix='/api/drive/data/';
export const isDriveConnectionPath=path=>path.startsWith(prefix)||path.startsWith(dataPrefix);
export function driveConfig(env){
 if(env.GOLDY_SHARED_DRIVE_ENABLED!=='true')return null;
 if(env.GOLDY_FIREBASE_PROJECT!==project||!env.GOOGLE_CLIENT_ID||!env.GOOGLE_CLIENT_SECRET||!env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON||!env.GOLDY_DRIVE_ENCRYPTION_KEY)throw Error('Shared Drive configuration incomplete');
 const redirectUri=origin+'/drive/oauth-callback.html',key=Buffer.from(env.GOLDY_DRIVE_ENCRYPTION_KEY,'base64');
 if(env.GOLDY_DRIVE_REDIRECT_URI!==redirectUri||key.length!==32)throw Error('Invalid shared Drive configuration');
 const credential=JSON.parse(env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON);
 if(credential.project_id!==project||credential.type!=='service_account')throw Error('Invalid Firebase configuration');
 return {key,credential,redirectUri,clientId:env.GOOGLE_CLIENT_ID,clientSecret:env.GOOGLE_CLIENT_SECRET};
}
export function makeDriveHttp({auth,connection,operate=null}){
 return async(req,res)=>{
  const respond=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(body))};
  if(req.headers.origin!==origin)return respond(403,{error:'Invalid origin'});
  res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Vary','Origin');
  const path=(req.url||'').split('?')[0],isData=path.startsWith(dataPrefix);
  const parts=isData?path.slice(dataPrefix.length).split('/'):[],app=parts[0],action=isData?parts[1]:path.slice(prefix.length);
  if(isData?(!operate||parts.length!==2||!Object.hasOwn(APP_ROOTS,app)||!['provision','list','read','create'].includes(action)):!actions.has(action))return respond(404,{error:'Not found'});
  if(req.method==='OPTIONS'){res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.writeHead(204);return res.end()}
  if(req.method!=='POST')return respond(405,{error:'POST required'});
  const match=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);
  if(!match)return respond(401,{error:'Verified Goldy Account required'});
  let uid;
  try{const claims=await auth.verifyIdToken(match[1],true);if(claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project||!claims.uid||claims.email_verified!==true)throw Error();const user=await auth.getUser(claims.uid);if(user.disabled||!user.emailVerified||user.uid!==claims.uid)throw Error();uid=user.uid}catch{return respond(401,{error:'Verified Goldy Account required'})}
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return respond(415,{error:'JSON required'});
  let body;try{body=await readJsonBody(req,isData&&action==='create'?270000:8192);if(!body||typeof body!=='object'||Array.isArray(body))throw Error()}catch{return respond(400,{error:'Invalid request'})}
  try{
   // Never accept UID, Google token, arbitrary redirect URI, or application directory from the client.
   const result=isData?await operate(uid,app,action,{id:body.id,...(Object.hasOwn(body,'data')?{data:body.data}:{})}):action==='finish'?await connection.finish(uid,{state:body.state,code:body.code}):await connection[action](uid);
   return respond(200,result);
  }catch{return respond(409,{error:'Drive connection operation could not be verified'})}
 };
}
export async function initializeSharedDrive(env){
 const config=driveConfig(env);if(!config)return null;
 const [{initializeApp,cert},{getAuth},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')]);
 const app=initializeApp({projectId:project,credential:cert(config.credential)},'goldy-shared-drive');
 const db=getFirestore(app),store=createDriveGrantStore(db,config.key),connection=createDriveConnection({store,...config});
 const operate=makeScopedData({connection,withProvisionLock:makeProvisionLock(db)});
 return {http:makeDriveHttp({auth:getAuth(app),connection,operate}),connection};
}
