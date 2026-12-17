import test from 'node:test';
import assert from 'node:assert/strict';
import {challengeFor,validateAuthorization,issueCode,validateCode,redeemCode,rotateRefresh,tokenDigest} from './oauth-grants.mjs';
const client={id:'client',redirectUris:['https://example.test/callback']}, resource='https://example.test/mcp', verifier='a'.repeat(43), now=1000000;
const request={client_id:client.id,redirect_uri:client.redirectUris[0],response_type:'code',code_challenge_method:'S256',code_challenge:challengeFor(verifier),resource,scope:'memory',state:'random-state'};
function fixture(){const {code,record}=issueCode(validateAuthorization(request,client,resource),'uid-a',now);return {record,input:{code,code_verifier:verifier,client_id:client.id,redirect_uri:request.redirect_uri,resource}}}
test('exact redirect, resource, state, S256 and scope required',()=>{
 for(const patch of [{redirect_uri:request.redirect_uri+'/bad'},{resource:resource+'/bad'},{state:''},{code_challenge_method:'plain'},{scope:'drive'}])
  assert.throws(()=>validateAuthorization({...request,...patch},client,resource),/invalid_request/);
 assert.equal(validateAuthorization(request,client,resource).clientId,client.id);
});
test('code is hashed, bound to client, redirect, resource and PKCE; expiration enforced',()=>{
 const {record,input}=fixture();assert.notEqual(record.digest,input.code);
 assert.equal(validateCode(record,input,now).uid,'uid-a');
 for(const patch of [{code_verifier:'b'.repeat(43)},{client_id:'other'},{redirect_uri:'https://example.test/other'},{resource:'https://other.test/mcp'}])
  assert.throws(()=>validateCode(record,{...input,...patch},now),/invalid_grant/);
 assert.throws(()=>validateCode(record,input,now+300000),/invalid_grant/);
});
test('code redemption and refresh rotation require transactional store; no raw tokens persisted',async()=>{
 const {record,input}=fixture();let codeRecord=record,grant;
 // Test double only. Production must use atomic durable storage.
 const store={async transactCode(key,fn){const n=fn(codeRecord);assert.equal(key,record.digest);codeRecord=null;grant=n.record;return n.result},
 async transactRefresh(key,fn){assert.equal(key,grant.refreshDigest);const n=fn(grant);grant=n.record;return n.result}};
 const first=await redeemCode(store,input,now);assert.equal(grant.accessDigest,tokenDigest(first.access_token));assert.equal(grant.refreshDigest,tokenDigest(first.refresh_token));
 assert.ok(!JSON.stringify(grant).includes(first.refresh_token));await assert.rejects(redeemCode(store,input,now),/invalid_grant/);
 const expires=grant.refreshExpiresAt;const second=await rotateRefresh(store,{refresh_token:first.refresh_token,client_id:client.id,resource},now+1000);
 assert.notEqual(first.refresh_token,second.refresh_token);assert.equal(grant.uid,'uid-a');assert.equal(grant.refreshExpiresAt,expires);
});
test('refresh rejects wrong resource and revoked/expired grant',async()=>{
 const {record,input}=fixture();let grant;
 const store={async transactCode(key,fn){const n=fn(record);grant=n.record;return n.result},async transactRefresh(key,fn){return fn(grant).result}};
 const t=await redeemCode(store,input,now), data={refresh_token:t.refresh_token,client_id:client.id,resource};
 await assert.rejects(rotateRefresh(store,{...data,resource:'https://other.test/mcp'},now),/invalid_grant/);
 await assert.rejects(rotateRefresh(store,data,grant.refreshExpiresAt),/invalid_grant/);
 grant.revoked=true;await assert.rejects(rotateRefresh(store,data,now),/invalid_grant/);
});
