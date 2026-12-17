// Firestore-backed grant storage candidate. Requires a trusted server-side Firestore
// instance for goldy-apps-account; never use browser Firebase credentials or memory fallback.
const digestPattern=/^[A-Za-z0-9_-]{43}$/;
const invalid=()=>{throw new Error('invalid_grant')};
const checked=x=>{if(typeof x!=='string'||!digestPattern.test(x))invalid();return x};
const prefix='goldyMcpOAuthV1';
export function createGrantStore(db) {
 if(!db||typeof db.collection!=='function'||typeof db.runTransaction!=='function')throw new Error('Durable Firestore required');
 const ref=(kind,key)=>db.collection(prefix+kind).doc(checked(key));
 const data=s=>s.exists?s.data():null;
 const codeRef=k=>ref('Codes',k), familyRef=k=>ref('Families',k), tokenRef=k=>ref('Tokens',k);
 function persist(tx,family,grant) {
  const r=grant.record;
  tx.create(tokenRef(r.accessDigest),{family,kind:'access'});
  tx.create(tokenRef(r.refreshDigest),{family,kind:'refresh'});
  return r;
 }
 return {
  async insertCode(record) {
   if(!record?.uid||!Number.isSafeInteger(record.expiresAt))invalid();
   await db.runTransaction(async tx=>{tx.create(codeRef(record.digest),record)});
  },
  async transactCode(key,derive) {
   return db.runTransaction(async tx=>{
    const code=codeRef(key), r=data(await tx.get(code));
    if(!r||r.used)invalid();
    const grant=derive(r), family=key;
    const next=persist(tx,family,grant);
    tx.create(familyRef(family),{...next,revoked:false});
    tx.update(code,{used:true});
    return grant.result;
   });
  },
  async transactRefresh(key,derive) {
   return db.runTransaction(async tx=>{
    const ptr=data(await tx.get(tokenRef(key)));
    if(!ptr||ptr.kind!=='refresh')invalid();
    const family=familyRef(ptr.family), current=data(await tx.get(family));
    if(!current||current.revoked||current.refreshDigest!==key)invalid();
    const grant=derive(current);
    const next=persist(tx,ptr.family,grant);
    // Old token pointers are intentionally retained as spent-token evidence;
    // only the current pair in the family can authenticate.
    tx.set(family,{...next,revoked:false});
    return grant.result;
   });
  },
  async readAccess(key,{clientId,resource,uid,now=Date.now()}) {
   return db.runTransaction(async tx=>{
    const ptr=data(await tx.get(tokenRef(key)));
    if(!ptr||ptr.kind!=='access')return null;
    const r=data(await tx.get(familyRef(ptr.family)));
    if(!r||r.revoked||r.accessDigest!==key||r.accessExpiresAt<=now||r.refreshExpiresAt<=now||
       r.clientId!==clientId||r.resource!==resource||r.scope!=='memory'||r.uid!==uid)return null;
    return {uid:r.uid,clientId:r.clientId,resource:r.resource,scope:r.scope};
   });
  },
  async revokeToken(key,{clientId,resource,uid,now=Date.now()}) {
   // A stale token may revoke only its own matching family. Never disclose existence.
   await db.runTransaction(async tx=>{
    const ptr=data(await tx.get(tokenRef(key)));
    if(!ptr)return;
    const family=familyRef(ptr.family), r=data(await tx.get(family));
    if(!r||r.revoked||r.uid!==uid||r.clientId!==clientId||r.resource!==resource)return;
    tx.update(family,{revoked:true,revokedAt:now});
   });
  }
 };
}
