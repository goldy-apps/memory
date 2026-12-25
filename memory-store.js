/* Single account-scoped durable store. Mutations and replica queue flags share one transaction. */
(function(root){
'use strict';
const key=owner=>owner||'guest';
const notificationPush=typeof module!=='undefined'&&module.exports?require('./memory-reminder-push.js'):root.GoldyMemoryReminderPush;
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
 function commit(owner,expected,notes,cursor,signal){return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old||old.rev!==expected)throw Error('Local data changed in another tab');const pending=notificationPush?.reconcile(owner,old.notes,notes,old.notificationIntents||[])||old.notificationIntents||[];const next={...old,rev:old.rev+1,notes,cursor:cursor??old.cursor,...(pending.length||old.notificationIntents?{notificationIntents:pending}:{})};put(key(owner),next);result(next)}))}
 function pendingNotificationIntents(owner,signal){if(typeof owner!=='string'||!owner.startsWith('uid:'))return Promise.resolve([]);return transact('readonly',signal,({get,result})=>get(key(owner),old=>result(old?.notificationIntents||[])))}
 function ackNotificationIntent(owner,commandId,signal){if(typeof owner!=='string'||!owner.startsWith('uid:'))return Promise.reject(Error('Account required'));return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old)throw Error('Account not ready');const pending=old.notificationIntents||[],next=pending.filter(c=>c.commandId!==commandId);if(next.length!==pending.length)put(key(owner),{...old,notificationIntents:next});result(next.length!==pending.length)}))}
 function cursor(owner){return transact('readonly',null,({get,result})=>get(key(owner),old=>result(old?.cursor||0)))}
 function canClaim(hasLegacy=false){return transact('readonly',null,({get,result})=>get('legacyClaim',old=>{if(old)return result(false);get('guest',guest=>result(!!(guest?.notes.length||hasLegacy))) }))}
 function claim(owner,expected,legacy,signal,categories=[]){if(!owner)throw Error('Account required');return transact('readwrite',signal,({get,put,result})=>get('legacyClaim',claimed=>{if(claimed)throw Error('Legacy data already claimed');get(key(owner),old=>{if(!old||old.rev!==expected)throw Error('Local data changed');get('guest',guest=>{const ids=new Set(old.notes.map(n=>n.id));const source=guest?.notes??legacy;const imported=source.filter(n=>!ids.has(n.id)).map(n=>{const copy=normalized(n);for(const k of Object.keys(copy))if(k.startsWith('_drive')||k.startsWith('_official')||k.endsWith('Conflict'))delete copy[k];return {...copy,_personalWanted:true,_dirtyPersonal:true,_dirtyOfficial:true,_localRev:makeId()}});const next={...old,rev:old.rev+1,notes:[...old.notes,...imported],claimedCategories:categories};put(key(owner),next);put('legacyClaim',{owner});result(next)})})}))}
 function selectProvider(owner,provider,signal){if(!owner||provider!=='google-drive')return Promise.reject(Error('Provider not connected'));return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old)throw Error('Account not ready');const next={...old,defaultProvider:provider};put(key(owner),next);result(provider)}))}
 function defaultProvider(owner){return transact('readonly',null,({get,result})=>get(key(owner),old=>result(old?.defaultProvider||'google-drive')))}
 function saveJMLearning(owner,expected,data,signal){return transact('readwrite',signal,({get,put,result})=>get(key(owner),old=>{if(!old|| (old.jmLearningRev||0)!==expected)throw Error('Learning changed in another tab');const next={...old,jmLearning:data,jmLearningRev:expected+1};put(key(owner),next);result(next.jmLearningRev)}))}
 return {openOwner,commit,pendingNotificationIntents,ackNotificationIntent,cursor,canClaim,claim,selectProvider,defaultProvider,saveJMLearning}
}
if(typeof module!=='undefined'&&module.exports)module.exports={createMemoryStore};else root.GoldyMemoryStore=createMemoryStore(root.indexedDB)
})(globalThis);
