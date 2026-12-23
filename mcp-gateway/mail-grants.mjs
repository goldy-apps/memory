// Encrypted per-account Gmail refresh-token store.
// One document per verified Goldy Account UID; the browser never receives a Google credential.
import {createCipheriv,createDecipheriv,createHash,createHmac,randomBytes} from 'node:crypto';

export const GMAIL_READ_SCOPE='https://www.googleapis.com/auth/gmail.readonly';
export const GMAIL_SEND_SCOPE='https://www.googleapis.com/auth/gmail.send';
export const isGmailSendScope=scope=>typeof scope==='string'&&scope.split(/\s+/).includes(GMAIL_SEND_SCOPE);
const collection='goldyMcpMailGrantsV1';

export function isGmailReadScope(scope){
 return typeof scope==='string'&&scope.split(/\s+/).filter(Boolean).includes(GMAIL_READ_SCOPE);
}
const base64Key=value=>{
 if(typeof value!=='string')return null;
 const key=/^[0-9a-f]{64}$/i.test(value)?Buffer.from(value,'hex'):
  /^[A-Za-z0-9+/]{43}=$/.test(value)?Buffer.from(value,'base64'):
  /^[A-Za-z0-9_-]{43}$/.test(value)?Buffer.from(value,'base64url'):null;
 return key?.length===32?key:null;
};
// A dedicated key is preferred. Otherwise derive a separated 32-byte mail key from an
// existing server-only secret so no extra Render variable is required.
export function mailEncryptionKey({dedicated,driveFallback,serviceAccountJson}={}){
 const explicit=base64Key(dedicated)||base64Key(driveFallback);
 if(explicit)return explicit;
 if(typeof serviceAccountJson!=='string'||serviceAccountJson.length<100)throw Error('Mail grant encryption key is not configured');
 return createHmac('sha256',serviceAccountJson).update('goldy-mail-grant-v1').digest();
}
const textId=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max&&!s.includes('\0');
const emailLike=s=>typeof s==='string'&&s.length<=254&&/^[^\s@]+@[^\s@]+$/.test(s);

export function createMailGrantStore(db,key){
 if(!Buffer.isBuffer(key)||key.length!==32||typeof db?.runTransaction!=='function')throw Error('Mail grant storage configuration invalid');
 const keyBytes=Buffer.from(key);
 const ref=uid=>{
  if(!textId(uid,128))throw Error('Invalid Goldy Account UID');
  return db.collection(collection).doc(createHash('sha256').update(uid).digest('hex'));
 };
 const context=(uid,email,scope=GMAIL_READ_SCOPE,v=1)=>Buffer.from(JSON.stringify(['goldy-mcp-mail-grant',v,uid,email,scope]));
 function seal(uid,{refreshToken,email,scope=GMAIL_READ_SCOPE}={}){
  if(!isGmailReadScope(scope))throw Error('Invalid Gmail grant scope');
  scope=isGmailSendScope(scope)?GMAIL_READ_SCOPE+' '+GMAIL_SEND_SCOPE:GMAIL_READ_SCOPE;const v=isGmailSendScope(scope)?2:1;
  if(!textId(refreshToken,8192)||!emailLike(email))throw Error('Invalid Gmail grant');
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',keyBytes,iv);
  cipher.setAAD(context(uid,email,scope,v));
  const ciphertext=Buffer.concat([cipher.update(refreshToken,'utf8'),cipher.final()]);
  return {v,scope,email,iv:iv.toString('base64url'),tag:cipher.getAuthTag().toString('base64url'),ciphertext:ciphertext.toString('base64url')};
 }
 function open(uid,r){
  if(![1,2].includes(r.v)||!isGmailReadScope(r.scope)||(r.v===1&&r.scope!==GMAIL_READ_SCOPE)||(r.v===2&&r.scope!==GMAIL_READ_SCOPE+' '+GMAIL_SEND_SCOPE)||!emailLike(r.email))throw Error('Invalid stored Gmail grant');
  try{
   const iv=Buffer.from(r.iv,'base64url'),tag=Buffer.from(r.tag,'base64url');
   if(iv.length!==12||tag.length!==16)throw Error();
   const decipher=createDecipheriv('aes-256-gcm',keyBytes,iv,{authTagLength:16});
   decipher.setAAD(context(uid,r.email,r.scope,r.v));decipher.setAuthTag(tag);
   const refreshToken=Buffer.concat([decipher.update(Buffer.from(r.ciphertext,'base64url')),decipher.final()]).toString('utf8');
   if(!textId(refreshToken,8192))throw Error();
   return {refreshToken,email:r.email,scope:r.scope};
  }catch{throw Error('Stored Gmail grant could not be verified')}
 }
 return {
  async get(uid){
   const doc=ref(uid);
   return db.runTransaction(async tx=>{
    const snap=await tx.get(doc);
    if(!snap.exists)return {status:'missing'};
    const row=snap.data();
    if(row.revoked===true)return {status:'revoked'};
    return {status:'active',...open(uid,row)};
   });
  },
  async save(uid,grant){
   const doc=ref(uid),row=seal(uid,grant);
   await db.runTransaction(async tx=>{tx.set(doc,{...row,revoked:false,updatedAt:Date.now()})});
   return true;
  },
  async upgrade(uid,grant,expectedEmail,expectedRefreshToken){
   const doc=ref(uid),row=seal(uid,grant);
   return db.runTransaction(async tx=>{const snap=await tx.get(doc);if(!snap.exists||snap.data().revoked===true)return false;const old=open(uid,snap.data());if(old.email.toLowerCase()!==expectedEmail.toLowerCase()||old.refreshToken!==expectedRefreshToken)return false;tx.set(doc,{...row,revoked:false,updatedAt:Date.now()});return true});
  },
  async revoke(uid){
   const doc=ref(uid);
   // Tombstone: a revoked account must re-consent instead of silently reusing an old token.
   await db.runTransaction(async tx=>{tx.set(doc,{v:1,revoked:true,updatedAt:Date.now()})});
   return true;
  }
 };
}
