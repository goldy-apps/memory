/* Single account-scoped durable store. Mutations and replica queue flags share one transaction. */
(function(root){
'use strict';
const key=owner=>owner||'guest';
const normalized=n=>({...n,task:n.task===true||n.category==='todo',_deleted:n._deleted===true||n.deleted===true});
function createMemoryStore(indexedDB,makeId=()=>crypto.randomUUID()){
 let dbPromise;
 function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open('goldy-memory-durable-v1',1);r.onupgradeneeded=()=>r.result.createObjectStore('state');r.onsuccess=()=>{r.result.onversionchange=()=>{r.result.close();dbPromise=null};resolve(r.result)};r.onerror=()=>{dbPromise=null;reject(r.error)};r.onblocked=()=>{dbPromise=null;reject(Error('database upgrade blocked'))}})}
 async function transact(mode,signal,fn){
  const conn=await db();if(signal?.aborted)throw Error('Account changed');
  return new Promise((resolve,reject)=>{const tx=conn.transaction('state',mode),store=tx.objectStore('state');let result,reason;
   const abort=()=>{reason=Error('Account changed');try{tx.abort()}catch{}};
   signal?.addEventListener('abort',abort,{once:true});
   const done=()=>signal?.removeEventListener('abort',abort);
   tx.oncomplete=()=>{done();resolve(result)};tx.onabort=()=>{done();reject(reason||tx.error||Error('Transaction aborted'))};tx.onerror=()=>{};
   const fail=e=>{reason=e;try{tx.abort()}catch{}};
   const get=(k,cb)=>{const req=store.get(k);req.onsuccess=()=>{try{if(signal?.aborted)throw Error('Account changed');cb(req.result)}catch(e){fail(e)}}};
   try{fn({get,put:(k,v)=>store.put(v,k),result:v=>{result=v}})}catch(e){fail(e)}
  });
 }
 function openOwner(owner,legacy,signal){return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(old)return result(old);get('legacyClaim',claim=>{const records=!owner&&claim?[]:legacy();const state={rev:0,cursor:0,notes:records.map(normalized)};put(key(owner),state);result(state)})}))}
 function commit(owner,expected,notes,cursor,signal){return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old||old.rev!==expected)throw Error('Local data changed in another tab');const next={...old,rev:old.rev+1,notes,cursor:cursor??old.cursor};put(key(owner),next);result(next)}))}
 // The new transport has its own cursor. Preserve the legacy cursor and receipts for audit.
 function prepareFirebase(owner,expected,signal){if(!owner)throw Error('Account required');return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{
  if(!old||old.rev!==expected)throw Error('Local data changed in another tab');
  if(old.firebaseReplicaInitialized===true)return result(old);
  const next={...old,rev:old.rev+1,firebaseReplicaInitialized:true,firebaseCursor:0,notes:old.notes.map(n=>({...n,_dirtyOfficial:true,_localRev:n._localRev||makeId()}))};
  put(key(owner),next);result(next);
 }))}
 function commitFirebase(owner,expected,notes,cursor,signal){return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{
  if(!old||old.rev!==expected||old.firebaseReplicaInitialized!==true||!Number.isSafeInteger(cursor)||cursor<(old.firebaseCursor||0))throw Error('Official cursor or local revision changed');
  const next={...old,rev:old.rev+1,notes,firebaseCursor:cursor};put(key(owner),next);result(next)
 }))}
 function firebaseCursor(owner){return transact('readonly',null,({get,result})=>get(key(owner),old=>result(old?.firebaseCursor||0)))}
 function cursor(owner){return transact('readonly',null,({get,result})=>get(key(owner),old=>result(old?.cursor||0)))}
 function canClaim(hasLegacy=false){return transact('readonly',null,({get,result})=>get('legacyClaim',old=>{if(old)return result(false);get('guest',guest=>result(!!(guest?.notes.length||hasLegacy))) }))}
 function claim(owner,expected,legacy,signal,categories=[]){if(!owner)throw Error('Account required');return transact('readwrite',signal,({get,put,result})=>get('legacyClaim',claimed=>{if(claimed)throw Error('Legacy data already claimed');get(key(owner),old=>{if(!old||old.rev!==expected)throw Error('Local data changed');get('guest',guest=>{const ids=new Set(old.notes.map(n=>n.id));const source=guest?.notes??legacy;const imported=source.filter(n=>!ids.has(n.id)).map(n=>{const copy=normalized(n);for(const k of Object.keys(copy))if(k.startsWith('_drive')||k.startsWith('_official')||k.startsWith('_firebase')||k.endsWith('Conflict'))delete copy[k];return {...copy,_personalWanted:true,_dirtyPersonal:true,_dirtyOfficial:true,_localRev:makeId()}});const next={...old,rev:old.rev+1,notes:[...old.notes,...imported],claimedCategories:categories};put(key(owner),next);put('legacyClaim',{owner});result(next)})})}))}
 function selectProvider(owner,provider,signal){if(!owner||provider!=='google-drive')return Promise.reject(Error('Provider not connected'));return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old)throw Error('Account not ready');const next={...old,defaultProvider:provider};put(key(owner),next);result(provider)}))}
 function defaultProvider(owner){return transact('readonly',null,({get,result})=>get(key(owner),old=>result(old?.defaultProvider||'google-drive')))}
 function saveJMLearning(owner,expected,data,signal){return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old|| (old.jmLearningRev||0)!==expected)throw Error('Learning changed in another tab');const next={...old,jmLearning:data,jmLearningRev:expected+1};put(key(owner),next);result(next.jmLearningRev)}))}
 return {openOwner,commit,cursor,prepareFirebase,commitFirebase,firebaseCursor,canClaim,claim,selectProvider,defaultProvider,saveJMLearning}
}
if(typeof module!=='undefined'&&module.exports)module.exports={createMemoryStore};else root.GoldyMemoryStore=createMemoryStore(root.indexedDB)
})(globalThis);
