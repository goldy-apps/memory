import {createCipheriv,createDecipheriv,createHash,hkdfSync,randomBytes} from 'node:crypto';
import {driveEncryptionKey} from './drive-grants.mjs';
import {resolveGoldyServiceAccount} from './drive-link-runtime.mjs';
const project='goldy-apps-account';
const api='https://generativelanguage.googleapis.com/v1beta/';
export const model='gemini-3.5-flash-lite';
const fail=(code,status=400)=>Object.assign(Error(code),{code,status});
const keyOk=k=>typeof k==='string'&&k.length>=20&&k.length<=512&&/^[A-Za-z0-9._-]+$/.test(k);
const validUid=u=>typeof u==='string'&&u.length>0&&u.length<=128;
const day=()=>new Date().toISOString().slice(0,10);
export function createGeminiRuntime({db,secret,verifyIdentity,allowedUid,fetchImpl=fetch,dailyLimit=30}){
 if(!Buffer.isBuffer(secret)||secret.length!==32||!validUid(allowedUid)||!Number.isSafeInteger(dailyLimit)||dailyLimit<1||dailyLimit>100)throw Error('Gemini config incomplete');
 const key=Buffer.from(hkdfSync('sha256',secret,Buffer.from('goldy-unified-ai-v1'),Buffer.from('gemini-credential'),32));
 const ref=uid=>db.collection('goldyUnifiedAIGrantsV1').doc(createHash('sha256').update(uid).digest('hex'));
 const aad=uid=>Buffer.from('goldy-gemini-v1:'+uid);
 const seal=(uid,s)=>{const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(aad(uid));const value=Buffer.concat([c.update(s,'utf8'),c.final()]);return {iv:iv.toString('base64url'),tag:c.getAuthTag().toString('base64url'),cipher:value.toString('base64url')}};
 const open=(uid,row)=>{const d=createDecipheriv('aes-256-gcm',key,Buffer.from(row.iv,'base64url'));d.setAAD(aad(uid));d.setAuthTag(Buffer.from(row.tag,'base64url'));return Buffer.concat([d.update(Buffer.from(row.cipher,'base64url')),d.final()]).toString('utf8')};
 async function google(path,raw,options={}){
  let res;try{res=await fetchImpl(api+path,{...options,headers:{'x-goog-api-key':raw,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(25000)})}catch{throw fail('provider_unavailable',503)}
  if(!res.ok)throw fail(res.status===429?'provider_quota':res.status===401||res.status===403?'provider_key_rejected':res.status===404?'provider_model_unavailable':'provider_unavailable',res.status===429?429:res.status===401||res.status===403||res.status===404?422:503);
  try{return await res.json()}catch{throw fail('provider_unavailable',503)}
 }
 // Verify the client's own token cannot access the server-only collection.
 // A random absent document plus an exists=true precondition guarantees no write.
 async function checkClientStorage(req){
  const token=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/)?.[1];
  if(!token)throw fail('authentication_required',401);
  const url='https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/goldyUnifiedAIGrantsV1/guard-'+randomBytes(24).toString('hex');
  try{
   const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
   const opts={headers,redirect:'error',signal:AbortSignal.timeout(10000)};
   const read=await fetchImpl(url,opts);
   if(read.status!==403)throw fail('storage_rules_unverified',503);
   const write=await fetchImpl(url+'?currentDocument.exists=true',{...opts,method:'PATCH',body:JSON.stringify({fields:{guard:{booleanValue:true}}})});
   if(write.status!==403)throw fail('storage_rules_unverified',503);
  }catch{throw fail('storage_rules_unverified',503)}
 }
 async function authenticate(req){
  const token=String(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/)?.[1];
  if(!token)throw fail('authentication_required',401);
  let user;try{user=await verifyIdentity(token)}catch{throw fail('authentication_required',401)}
  if(user?.uid!==allowedUid||!user.emailVerified||user.disabled)throw fail('authentication_required',401);
  return user.uid;
 }
 async function execute(uid,input){
  if(uid!==allowedUid)throw fail('authentication_required',401);
  const action=input?.action,doc=ref(uid),read=async tx=>{const s=await tx.get(doc);return s.exists?s.data():{}};
  if(action==='status')return db.runTransaction(async tx=>{const r=await read(tx);return {bound:!!r.cipher,model,revision:r.revision||0,limit:dailyLimit}});
  if(action==='bind'){
   if(!keyOk(input.apiKey)||input.consent!==true||!Number.isSafeInteger(input.revision))throw fail('invalid_binding');
   // Only metadata verification: no automatic text generation or billing enrollment.
   const info=await google('models/'+model,input.apiKey);
   if(info.name!=='models/'+model||!info.supportedGenerationMethods?.includes('generateContent'))throw fail('provider_model_unavailable',422);
   const encrypted=seal(uid,input.apiKey);
   return db.runTransaction(async tx=>{const r=await read(tx);if((r.revision||0)!==input.revision)throw fail('binding_changed',409);
    const revision=(r.revision||0)+1;tx.set(doc,{...encrypted,revision,day:r.day||'',count:r.count||0,updatedAt:Date.now()});return {bound:true,model,revision,limit:dailyLimit}});
  }
  if(action==='unbind'){
   return db.runTransaction(async tx=>{const r=await read(tx);if((r.revision||0)!==input.revision)throw fail('binding_changed',409);
    const revision=(r.revision||0)+1;tx.set(doc,{revision,day:r.day||'',count:r.count||0,updatedAt:Date.now()});return {bound:false,model,revision,limit:dailyLimit}});
  }
  if(action!=='send'||typeof input.text!=='string'||!input.text.trim()||input.text.length>12000)throw fail('invalid_message');
  const result=await db.runTransaction(async tx=>{const r=await read(tx);if(!r.cipher||(r.revision||0)!==input.revision)throw fail('binding_changed',409);
   let raw;try{raw=open(uid,r)}catch{throw fail('binding_unavailable',503)}
   const d=day(),count=r.day===d?r.count||0:0;if(count>=dailyLimit)throw fail('daily_limit',429);
   tx.set(doc,{...r,day:d,count:count+1});return {raw,revision:r.revision}});
  // No retries or model fallback; only the explicitly requested prompt is sent.
  const response=await google('models/'+model+':generateContent',result.raw,{method:'POST',body:JSON.stringify({contents:[{role:'user',parts:[{text:input.text}]}],generationConfig:{maxOutputTokens:2048}})});
  const text=response.candidates?.[0]?.content?.parts?.filter(p=>typeof p.text==='string'&&!p.thought).map(p=>p.text).join('')||'';
  if(!text.trim())throw fail('provider_no_response',422);
  const still=await db.runTransaction(async tx=>{const r=await read(tx);return r.revision===result.revision&&!!r.cipher});
  if(!still)throw fail('binding_changed',409);
  return {text,model};
 }
 return {authenticate,execute,checkClientStorage};
}
export async function initializeGemini(env){
 // Pilot only, default off. Existing Goldy Account/Firestore; no new provider subscription.
 if(env.GOLDY_GEMINI_PILOT_ENABLED!=='true')return null;
 if(env.GOLDY_FIREBASE_PROJECT!==project||!env.GOLDY_ALLOWED_UID)throw Error('Gemini identity unavailable');
 const cred=resolveGoldyServiceAccount(env);if(cred.issue!=='none')throw Error('Gemini storage unavailable');
 const secret=driveEncryptionKey(env.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY);
 const [{initializeApp,cert,getApps},{getAuth},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/auth'),import('firebase-admin/firestore')]);
 const name='goldy-unified-gemini-v1',app=getApps().find(a=>a.name===name)||initializeApp({projectId:project,credential:cert(cred.key)},name);
 const auth=getAuth(app);
 return createGeminiRuntime({db:getFirestore(app),secret,allowedUid:env.GOLDY_ALLOWED_UID,verifyIdentity:async token=>{const claims=await auth.verifyIdToken(token,true);if(claims.aud!==project||claims.email_verified!==true)return null;return auth.getUser(claims.uid)}});
}
