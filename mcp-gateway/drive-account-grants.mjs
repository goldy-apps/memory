// Account-owned encrypted Google Drive grants. Server only. No bearer tokens in browser storage.
import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';
const scope='https://www.googleapis.com/auth/drive.file';
const uidOK=u=>typeof u==='string'&&u.length>0&&u.length<=128;
const random=()=>randomBytes(32).toString('base64url');
const digest=v=>createHash('sha256').update(v).digest('hex');
const tokenPattern=/^[A-Za-z0-9_-]{43}$/;
const fail=()=>{throw Error('Drive connection unavailable or not verified')};
export function createDriveGrantStore(db,key){
 if(!db||!Buffer.isBuffer(key)||key.length!==32)throw Error('Durable encrypted grant storage required');
 const ref=(kind,id)=>db.collection('goldyDriveV1'+kind).doc(digest(id));
 const data=s=>s.exists?s.data():null;
 function seal(uid,secret){const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',key,iv);c.setAAD(Buffer.from('goldy-drive-v1:'+uid));return [iv.toString('base64url'),Buffer.concat([c.update(secret,'utf8'),c.final()]).toString('base64url'),c.getAuthTag().toString('base64url')].join('.')}
 function open(uid,value){const [iv,cipher,tag]=value.split('.').map(x=>Buffer.from(x,'base64url'));const d=createDecipheriv('aes-256-gcm',key,iv);d.setAAD(Buffer.from('goldy-drive-v1:'+uid));d.setAuthTag(tag);return Buffer.concat([d.update(cipher),d.final()]).toString('utf8')}
 return {
  async begin(uid,state,verifier,now){if(!uidOK(uid)||!tokenPattern.test(state)||!tokenPattern.test(verifier))fail();await db.runTransaction(async tx=>{const g=data(await tx.get(ref('Accounts',uid)));if(g?.active)fail();tx.create(ref('States',state),{uid,verifier:seal(uid,verifier),generation:g?.generation||null,expiresAt:now+600000,used:false})})},
  async consume(uid,state,now){if(!uidOK(uid)||!tokenPattern.test(state))fail();return db.runTransaction(async tx=>{const s=ref('States',state),r=data(await tx.get(s));const g=data(await tx.get(ref('Accounts',uid)));if(!r||r.uid!==uid||r.used||r.expiresAt<=now||g?.active||(g?.generation||null)!==r.generation)fail();tx.update(s,{used:true});return {verifier:open(uid,r.verifier),generation:r.generation}})},
  async bind(uid,expected,permissionId,refreshToken){if(!uidOK(uid)||typeof permissionId!=='string'||!permissionId||typeof refreshToken!=='string'||!refreshToken)fail();const generation=random();await db.runTransaction(async tx=>{const a=ref('Accounts',uid),g=data(await tx.get(a));if(g?.active||(g?.generation||null)!==expected)fail();tx.set(a,{active:true,generation,permissionId,secret:seal(uid,refreshToken),updatedAt:Date.now()})});return generation},
  async read(uid){if(!uidOK(uid))fail();const g=data(await ref('Accounts',uid).get());return g?.active?{generation:g.generation,permissionId:g.permissionId,refreshToken:open(uid,g.secret)}:null},
  async matches(uid,generation){const g=data(await ref('Accounts',uid).get());return g?.active===true&&g.generation===generation},
  async rotate(uid,generation,oldToken,newToken){await db.runTransaction(async tx=>{const a=ref('Accounts',uid),g=data(await tx.get(a));if(!g?.active||g.generation!==generation||open(uid,g.secret)!==oldToken)fail();tx.update(a,{secret:seal(uid,newToken),updatedAt:Date.now()})})},
  async disconnect(uid){if(!uidOK(uid))fail();return db.runTransaction(async tx=>{const a=ref('Accounts',uid),g=data(await tx.get(a));const refreshToken=g?.active?open(uid,g.secret):null;tx.set(a,{active:false,generation:random(),updatedAt:Date.now()});return refreshToken})}
 };
}
export function createDriveConnection({store,clientId,clientSecret,redirectUri,fetcher=fetch,now=Date.now}){
 if(!store||!clientId||!clientSecret||!redirectUri)throw Error('Drive OAuth configuration incomplete');
 const request=async(url,options={})=>{const r=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)fail();return r.json()};
 const exchange=params=>request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:clientId,client_secret:clientSecret,...params})});
 function verifyGrant(t){const scopes=String(t.scope||'').split(/\s+/);if(!t.access_token||!scopes.includes(scope)||scopes.some(s=>s.startsWith('https://www.googleapis.com/auth/drive')&&s!==scope))fail()}
 async function identity(token){const r=await request('https://www.googleapis.com/drive/v3/about?fields=user(permissionId)',{headers:{Authorization:'Bearer '+token}});if(typeof r.user?.permissionId!=='string'||!r.user.permissionId)fail();return r.user.permissionId}
 return {
  async start(uid){const state=random(),verifier=random();await store.begin(uid,state,verifier,now());const p=new URLSearchParams({client_id:clientId,redirect_uri:redirectUri,response_type:'code',scope,access_type:'offline',prompt:'consent',state,code_challenge:createHash('sha256').update(verifier).digest('base64url'),code_challenge_method:'S256'});return {authorizationUrl:'https://accounts.google.com/o/oauth2/v2/auth?'+p}},
  async finish(uid,{state,code}){if(typeof code!=='string'||!code||code.length>4096)fail();const pending=await store.consume(uid,state,now());const t=await exchange({grant_type:'authorization_code',code,code_verifier:pending.verifier,redirect_uri:redirectUri});verifyGrant(t);if(!t.refresh_token)fail();const permissionId=await identity(t.access_token);await store.bind(uid,pending.generation,permissionId,t.refresh_token);return {connected:true}},
  async status(uid){return {connected:!!await store.read(uid)}},
  async access(uid){const g=await store.read(uid);if(!g)fail();const t=await exchange({grant_type:'refresh_token',refresh_token:g.refreshToken});verifyGrant(t);if(await identity(t.access_token)!==g.permissionId||!await store.matches(uid,g.generation))fail();if(t.refresh_token&&t.refresh_token!==g.refreshToken)await store.rotate(uid,g.generation,g.refreshToken,t.refresh_token);return {accessToken:t.access_token,permissionId:g.permissionId,assertActive:async()=>{if(!await store.matches(uid,g.generation))fail()}}},
  async disconnect(uid){const token=await store.disconnect(uid);if(!token)return {connected:false,googleRevoked:true};try{const r=await fetcher('https://oauth2.googleapis.com/revoke',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token}),redirect:'error',signal:AbortSignal.timeout(15000)});return {connected:false,googleRevoked:r.ok}}catch{return {connected:false,googleRevoked:false}}}
 };
}
