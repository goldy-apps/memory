import test from 'node:test';
import assert from 'node:assert/strict';
import {createGrantStore} from './firestore-grants.mjs';
import {challengeFor,validateAuthorization,issueCode,redeemCode,rotateRefresh,tokenDigest} from './oauth-grants.mjs';
// Serial transaction double: tests contract and atomic staging, not live Firestore.
function fakeDb(){
 let rows=new Map(),tail=Promise.resolve();
 return {collection:n=>({doc:k=>n+'/'+k}),runTransaction(fn){
  const task=tail.then(async()=>{
   const working=new Map(rows),tx={get:async k=>({exists:working.has(k),data:()=>working.get(k)}),
    create(k,v){if(working.has(k))throw Error('exists');working.set(k,structuredClone(v))},
    update(k,v){if(!working.has(k))throw Error('missing');working.set(k,{...working.get(k),...v})},
    set(k,v){working.set(k,structuredClone(v))}};
   const result=await fn(tx);rows=working;return result;
  });tail=task.catch(()=>{});return task;
 }};
}
const now=1000000,uid='uid-a',clientId='client-a',resource='https://example.test/mcp',redirect='https://example.test/cb',v='a'.repeat(43);
const binding={uid,clientId,resource,now};
async function fixture(){
 const db=fakeDb(),store=createGrantStore(db);
 const req=validateAuthorization({client_id:clientId,redirect_uri:redirect,response_type:'code',code_challenge_method:'S256',code_challenge:challengeFor(v),resource,scope:'memory',state:'s'},{id:clientId,redirectUris:[redirect]},resource);
 const {code,record}=issueCode(req,uid,now);await store.insertCode(record);
 return {db,store,input:{code,code_verifier:v,client_id:clientId,redirect_uri:redirect,resource}};
}
test('one code can only be redeemed once including competing requests',async()=>{
 const {store,input}=await fixture();const results=await Promise.allSettled([redeemCode(store,input,now),redeemCode(store,input,now)]);
 assert.equal(results.filter(x=>x.status==='fulfilled').length,1);
});
test('rotation invalidates old access and refresh, survives adapter recreation',async()=>{
 const {db,store,input}=await fixture();const old=await redeemCode(store,input,now);
 assert.equal((await store.readAccess(tokenDigest(old.access_token),binding)).uid,uid);
 const freshStore=createGrantStore(db),r={refresh_token:old.refresh_token,client_id:clientId,resource};
 const next=await rotateRefresh(freshStore,r,now+1);
 assert.equal(await store.readAccess(tokenDigest(old.access_token),binding),null);
 await assert.rejects(rotateRefresh(store,r,now+2),/invalid_grant/);
 assert.equal((await store.readAccess(tokenDigest(next.access_token),binding)).uid,uid);
});
test('account, client and audience isolation plus expiry and revocation',async()=>{
 const {store,input}=await fixture();const t=await redeemCode(store,input,now),key=tokenDigest(t.access_token),refresh=tokenDigest(t.refresh_token);
 for(const wrong of [{uid:'uid-b'},{clientId:'client-b'},{resource:'https://other.test/mcp'},{now:now+900000}])assert.equal(await store.readAccess(key,{...binding,...wrong}),null);
 await store.revokeToken(refresh,{...binding,uid:'uid-b'});assert.ok(await store.readAccess(key,binding));
 await store.revokeToken(refresh,binding);assert.equal(await store.readAccess(key,binding),null);
 await assert.rejects(rotateRefresh(store,{refresh_token:t.refresh_token,client_id:clientId,resource},now),/invalid_grant/);
});
test('failed derivation never consumes a code',async()=>{
 const {store,input}=await fixture();await assert.rejects(redeemCode(store,{...input,code_verifier:'b'.repeat(43)},now),/invalid_grant/);
 assert.ok((await redeemCode(store,input,now)).access_token);
});
