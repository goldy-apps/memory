import {createCipheriv,createDecipheriv,createHash,randomBytes} from 'node:crypto';

export const DRIVE_FILE_SCOPE='https://www.googleapis.com/auth/drive.file';
export function isDriveFileScope(scope){
 return typeof scope==='string' && scope.trim()===DRIVE_FILE_SCOPE;
}
export function driveEncryptionKey(value){
 const bad=()=>new Error('Drive grant encryption key must be a 32-byte base64 or hex value');
 if(typeof value!=='string')throw bad();
 const key=/^[0-9a-f]{64}$/i.test(value)?Buffer.from(value,'hex'):
   /^[A-Za-z0-9+/]{43}=$/.test(value)?Buffer.from(value,'base64'):
   /^[A-Za-z0-9_-]{43}$/.test(value)?Buffer.from(value,'base64url'):null;
 if(key?.length!==32)throw bad();
 return key;
}
const textId=(s,max)=>typeof s==='string'&&s.length>0&&s.length<=max&&!s.includes('\0');
const decode=x=>Buffer.from(x,'base64url');
export function createDriveGrantStore(db,key){
 if(!Buffer.isBuffer(key)||key.length!==32||typeof db?.runTransaction!=='function')throw Error('Drive grant storage configuration invalid');
 key=Buffer.from(key);
 const ref=uid=>{
  if(!textId(uid,128))throw Error('Invalid Goldy Account UID');
  return db.collection('goldyMcpDriveGrantsV1').doc(createHash('sha256').update(uid).digest('hex'));
 };
 const context=(uid,permissionId,rootId,pendingUntil)=>Buffer.from(JSON.stringify(pendingUntil?['goldy-mcp-drive-grant',3,uid,permissionId,DRIVE_FILE_SCOPE,pendingUntil]:rootId?['goldy-mcp-drive-grant',2,uid,permissionId,DRIVE_FILE_SCOPE,rootId]:['goldy-mcp-drive-grant',1,uid,permissionId,DRIVE_FILE_SCOPE]));
 function seal(uid,{refreshToken,permissionId,scope,rootId,pendingUntil}={}){
  if(!textId(refreshToken,8192)||!textId(permissionId,250)||!isDriveFileScope(scope)||(rootId!==undefined&&(typeof rootId!=='string'||!/^[A-Za-z0-9_-]{1,250}$/.test(rootId))))throw Error('Invalid scoped Drive grant');
  if(pendingUntil!==undefined&&(!Number.isSafeInteger(pendingUntil)||pendingUntil<=0||rootId!==undefined))throw Error('Invalid pending Drive grant');
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);
  cipher.setAAD(context(uid,permissionId,rootId,pendingUntil));
  const ciphertext=Buffer.concat([cipher.update(refreshToken,'utf8'),cipher.final()]);
  return {v:pendingUntil?3:rootId?2:1,...(pendingUntil?{pendingUntil}:{}),...(rootId?{rootId}:{}),scope:DRIVE_FILE_SCOPE,permissionId,iv:iv.toString('base64url'),tag:cipher.getAuthTag().toString('base64url'),ciphertext:ciphertext.toString('base64url')};
 }
 function open(uid,r){
  if(![1,2,3].includes(r.v)||!isDriveFileScope(r.scope)||!textId(r.permissionId,250)||(r.v===2&&(typeof r.rootId!=='string'||!/^[A-Za-z0-9_-]{1,250}$/.test(r.rootId)))||(r.v!==2&&r.rootId!==undefined)||(r.v===3&&(!Number.isSafeInteger(r.pendingUntil)||r.pendingUntil<=0))||(r.v!==3&&r.pendingUntil!==undefined))throw Error('Invalid stored Drive grant');
  try{
   const iv=decode(r.iv),tag=decode(r.tag);
   if(iv.length!==12||tag.length!==16)throw Error();
   const decipher=createDecipheriv('aes-256-gcm',key,iv,{authTagLength:16});
   decipher.setAAD(context(uid,r.permissionId,r.v===2?r.rootId:undefined,r.v===3?r.pendingUntil:undefined));decipher.setAuthTag(tag);
   const refreshToken=Buffer.concat([decipher.update(decode(r.ciphertext)),decipher.final()]).toString('utf8');
   if(!textId(refreshToken,8192))throw Error();
   return {refreshToken,permissionId:r.permissionId,scope:r.scope,...(r.v===2?{rootId:r.rootId}:{}),...(r.v===3?{pendingUntil:r.pendingUntil}:{})};
  }catch{throw Error('Stored Drive grant could not be verified')}
 }
 return {
  async get(uid){
   const doc=ref(uid);
   return db.runTransaction(async tx=>{
    const s=await tx.get(doc);
    if(!s.exists)return {status:'missing'};
    const r=s.data();
    if(r.revoked===true)return {status:'revoked'};
    const value=open(uid,r);if(r.v===3){if(value.pendingUntil<=Date.now()){tx.set(doc,{v:1,revoked:true,updatedAt:Date.now()});return {status:'revoked'}}return {status:'pending',...value}}
    return {status:'active',...value};
   });
  },
  async save(uid,grant,{ifMissing=false,preserveBinding=false}={}){
   const doc=ref(uid), row=seal(uid,grant);
   return db.runTransaction(async tx=>{
    if(ifMissing||preserveBinding){const prior=await tx.get(doc);if(prior.exists){if(ifMissing)return false;const previous=prior.data();if(previous.revoked!==true){const linked=open(uid,previous);if(linked.permissionId!==grant.permissionId||(linked.rootId&&linked.rootId!==grant.rootId))throw Error('Existing Drive binding differs');}}}
    tx.set(doc,{...row,updatedAt:Date.now()});
    return true;
   });
  },
  async savePending(uid,grant){
   const doc=ref(uid),pendingUntil=Date.now()+24*60*60*1000,row=seal(uid,{...grant,pendingUntil});
   return db.runTransaction(async tx=>{
    const prior=await tx.get(doc);
    if(prior.exists&&prior.data().revoked!==true){
     const stored=prior.data(),linked=open(uid,stored);
     if(linked.permissionId!==grant.permissionId)return false;
     if(stored.v!==3)return false; // never replace an active grant
    }
    tx.set(doc,{...row,updatedAt:Date.now()});return true;
   });
  },
  async activatePending(uid,pending,rootId){
   const doc=ref(uid);
   return db.runTransaction(async tx=>{
    const prior=await tx.get(doc);if(!prior.exists||prior.data().v!==3||prior.data().revoked===true)return false;
    const linked=open(uid,prior.data());
    if(linked.pendingUntil<=Date.now()||linked.pendingUntil!==pending.pendingUntil||linked.refreshToken!==pending.refreshToken||linked.permissionId!==pending.permissionId)return false;
    const row=seal(uid,{refreshToken:linked.refreshToken,permissionId:linked.permissionId,scope:linked.scope,rootId});
    tx.set(doc,{...row,updatedAt:Date.now()});return true;
   });
  },
  async revoke(uid){
   const doc=ref(uid);
   // Leave a tombstone so pre-existing credentials cannot silently relink.
   await db.runTransaction(async tx=>{tx.set(doc,{v:1,revoked:true,updatedAt:Date.now()});});
  }
 };
}
