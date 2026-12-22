import test from 'node:test';
import assert from 'node:assert/strict';
import {createOAuthProtocol,parseOAuthForm} from './oauth-protocol.mjs';
import {challengeFor,tokenDigest} from './oauth-grants.mjs';
const issuer='https://example.test',resource=issuer+'/mcp',client={id:'chat',redirectUris:['https://client.test/callback']},v='x'.repeat(43),ct='application/x-www-form-urlencoded';
const input={client_id:client.id,redirect_uri:client.redirectUris[0],resource,response_type:'code',scope:'memory',state:'s',code_challenge:challengeFor(v),code_challenge_method:'S256'};
const form=x=>new URLSearchParams(x).toString();
function fixture({fail=false,issuerIdentification=false}={}){
 const codes=new Map(),grants=new Map();
 const store={async insertCode(r){if(fail)throw Error('private details');codes.set(r.digest,r)},
 async transactCode(k,fn){const g=fn(codes.get(k));codes.delete(k);grants.set(g.record.accessDigest,g.record);return g.result},
 async transactRefresh(){throw Error('invalid_grant')},
 async readAccess(k,b){const r=grants.get(k);return r?.uid===b.uid?r:null},async revokeToken(){}};
 const p=createOAuthProtocol({issuer,resource,client:{...client,issuerIdentification},store,clock:()=>1000,verifyConsent:async(req,ctx)=>ctx?.valid&&req.state==='s'?{approved:true,uid:'uid-a'}:null});
 return {p,codes};
}
test('metadata and form restrictions',()=>{
 const {p}=fixture();assert.equal(p.authorizationMetadata().body.token_endpoint,issuer+'/oauth/token');
 assert.equal(p.resourceMetadata().body.resource,resource);
 assert.throws(()=>parseOAuthForm('a=1&a=2',ct),/invalid_request/);
 assert.throws(()=>parseOAuthForm('a=1','application/json'),/invalid_request/);
});
test('no redirect or authorization code without verified consent or exact redirect',async()=>{
 const {p,codes}=fixture();assert.equal((await p.approve(input,{valid:false})).status,403);
 assert.equal((await p.approve({...input,redirect_uri:'https://evil.test'},{valid:true})).status,400);
 assert.equal(codes.size,0);
});
test('approved code is persisted before redirect; token consumes code; no caching',async()=>{
 const {p,codes}=fixture();const a=await p.approve(input,{valid:true});assert.equal(a.status,303);
 const u=new URL(a.headers.Location),code=u.searchParams.get('code');assert.equal(u.searchParams.get('state'),'s');
 assert.ok(codes.has(tokenDigest(code)));assert.ok(!JSON.stringify([...codes.values()]).includes(code));
 const raw=form({grant_type:'authorization_code',client_id:client.id,resource,redirect_uri:input.redirect_uri,code,code_verifier:v});
 const t=await p.token(raw,ct);assert.equal(t.status,200);assert.equal(t.headers['Cache-Control'],'no-store');
 assert.equal((await p.token(raw,ct)).body.error,'invalid_grant');
 assert.equal(await p.authenticate(t.body.access_token,'uid-b'),null);
});
test('storage failure does not expose code or internals',async()=>{
 const {p}=fixture({fail:true});const r=await p.approve(input,{valid:true});
 assert.equal(r.status,503);assert.equal(r.headers.Location,undefined);assert.equal(r.body.error,'temporarily_unavailable');
 assert.equal((await p.revoke(form({client_id:client.id,token:'x'}),ct)).status,403);
});

test('issuer identification is returned on approved and denied valid redirect, never on an invalid callback',async()=>{
 const {p}=fixture({issuerIdentification:true});
 assert.equal(p.authorizationMetadata().body.authorization_response_iss_parameter_supported,true);
 const success=new URL((await p.approve(input,{valid:true})).headers.Location);
 assert.equal(success.searchParams.get('iss'),issuer);assert.ok(success.searchParams.get('code'));
 const denied=new URL((await p.approve(input,{valid:false})).headers.Location);
 assert.equal(denied.searchParams.get('iss'),issuer);assert.equal(denied.searchParams.get('error'),'access_denied');assert.equal(denied.searchParams.has('code'),false);
 assert.equal((await p.approve({...input,redirect_uri:'https://evil.test'},{valid:true})).status,400);
});
