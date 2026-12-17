import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createOAuthHttp,isOAuthPath} from './oauth-http.mjs';
const origin='https://example.test',redirect='https://client.test/cb';
function setup(){
 const calls=[],protocol={authorizationMetadata:()=>({status:200,body:{issuer:origin}}),resourceMetadata:()=>({status:200,body:{resource:origin+'/mcp'}}),
 validateRequest(input){if(input.redirect_uri!==redirect)throw Error('invalid_request');return {redirectUri:redirect}},async approve(input,ctx){calls.push(ctx);return {status:303,headers:{Location:redirect},body:null}},
 async token(raw){calls.push(raw);return {status:200,body:{token_type:'Bearer'}}},async revoke(raw,ct,uid){return {status:uid?200:403,body:{}}}};
 const handler=createOAuthHttp({origin,protocol,consent:{async begin(){return {id:'id',csrf:'csrf',cookie:'__Host-goldy-consent=secret; Path=/; HttpOnly; Secure; SameSite=Lax'}}}});
 async function request(url,method='GET',headers={},body=''){const req=Readable.from([Buffer.from(body)]);Object.assign(req,{url,method,headers});const out={};const res={headersSent:false,writeHead(status,headers){Object.assign(out,{status,headers});this.headersSent=true},end(body){out.body=body}};out.handled=await handler(req,res);return out}
 return {request,calls}
}
test('both protected-resource metadata paths, exact route and methods',async()=>{const {request}=setup();for(const p of ['/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp','/.well-known/oauth-authorization-server'])assert.equal((await request(p)).status,200);assert.equal((await request('/other')).handled,false);assert.equal((await request('/oauth/token')).status,405);assert.equal(isOAuthPath('/oauth/token/'),false)});
test('authorization page requires registered redirect and contains strict origin/source and CSP',async()=>{const {request}=setup();assert.equal((await request('/oauth/authorize?redirect_uri=https://evil.test')).status,400);const x=await request('/oauth/authorize?'+new URLSearchParams({redirect_uri:redirect,state:'"><script>alert(1)</script>'}));assert.equal(x.status,200);assert.match(x.headers['Content-Security-Policy'],/frame-ancestors 'none'/);assert.match(x.headers['Set-Cookie'],/HttpOnly/);assert.match(x.body,/e.origin!==origin\|\|e.source!==popup/);assert.ok(!x.body.includes('<script>alert(1)</script>'))});
test('cross-origin approval and duplicate form rejected; same-origin context passed',async()=>{const {request,calls}=setup(),headers={'content-type':'application/x-www-form-urlencoded',origin,cookie:'__Host-goldy-consent=secret'};
 assert.equal((await request('/oauth/approve','POST',{...headers,origin:'https://evil.test'},'id_token=x')).status,403);
 assert.equal((await request('/oauth/approve','POST',headers,'id_token=x&id_token=y')).status,400);
 assert.equal(calls.length,0);const r=await request('/oauth/approve','POST',headers,'id_token=x&consent_id=a&csrf=b');assert.equal(r.status,303);assert.equal(calls[0].browserSecret,'secret');assert.match(r.headers['Set-Cookie'],/Max-Age=0/)});
test('token endpoint is bounded and revocation locked without identity',async()=>{const {request}=setup(),h={'content-type':'application/x-www-form-urlencoded'};assert.equal((await request('/oauth/token','POST',h,'x='+ 'x'.repeat(17000))).status,400);assert.equal((await request('/oauth/token','POST',h,'grant_type=authorization_code')).status,200);assert.equal((await request('/oauth/revoke','POST',h,'token=x')).status,403)});
