import test from 'node:test';
import {generateKeyPairSync} from 'node:crypto';
const testPem=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey;
import assert from 'node:assert/strict';
import {runtimeConfig,makeRuntime} from './oauth-runtime.mjs';
const env={GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),GOLDY_OAUTH_ENABLED:'true',GOLDY_OAUTH_INTEGRATION_VERIFIED:'true',GOLDY_FIREBASE_PROJECT:'goldy-apps-account',RENDER_EXTERNAL_URL:'https://goldy-apps-mcp.onrender.com',GOLDY_ALLOWED_UID:'uid-a',GOLDY_OAUTH_CLIENT_ID:'chat',GOLDY_OAUTH_REDIRECT_URIS:JSON.stringify(['https://client.test/cb']),GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'goldy-apps-account',type:'service_account',client_email:'test@example.test',private_key:testPem})};
test('runtime requires explicit verified release and correct project',()=>{
 assert.equal(runtimeConfig({}),null);assert.equal(runtimeConfig({...env,GOLDY_OAUTH_INTEGRATION_VERIFIED:'false'}),null);
 assert.throws(()=>runtimeConfig({...env,GOLDY_FIREBASE_PROJECT:'other'}),/incomplete/);
 assert.throws(()=>runtimeConfig({...env,GOLDY_OAUTH_REDIRECT_URIS:'["http://client.test/cb"]'}),/invalid/);
 assert.throws(()=>runtimeConfig({...env,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'{}'}),/invalid/);
 assert.throws(()=>runtimeConfig({...env,GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:'invalid'}),/encryption key/);
 assert.equal(runtimeConfig(env).project,'goldy-apps-account');
});
test('runtime rejects malformed or unknown opaque tokens before account access',async()=>{
 let calls=0;const db={collection:n=>({doc:k=>n+'/'+k}),async runTransaction(fn){return fn({get:async()=>({exists:false})})}};
 const auth={async getUser(){calls++;throw Error('must not call')}};
 const r=makeRuntime({config:runtimeConfig(env),auth,db});assert.equal(await r.authenticate('Bearer invalid'),null);assert.equal(await r.authenticate('Bearer '+'a'.repeat(43)),null);assert.equal(calls,0);
});


test('OAuth revocation requires a verified current Goldy Account bearer',async()=>{
 const {Readable}=await import('node:stream');
 const db={collection:n=>({doc:k=>n+'/'+k}),runTransaction:async fn=>fn({get:async()=>({exists:false})})};
 let checks=0;
 const auth={
  async verifyIdToken(token,checkRevoked){
   checks++;assert.equal(checkRevoked,true);
   if(token!=='valid-firebase-token')throw Error('invalid token');
   return {uid:'uid-a',email_verified:true,aud:'goldy-apps-account',iss:'https://securetoken.google.com/goldy-apps-account'};
  },
  async getUser(uid){return {uid,emailVerified:true,disabled:false}}
 };
 const runtime=makeRuntime({config:runtimeConfig(env),auth,db});
 async function revoke(authorization){
  const req=Readable.from(['client_id=chat&token=invalid-token']);
  Object.assign(req,{url:'/oauth/revoke',method:'POST',headers:{'content-type':'application/x-www-form-urlencoded',...(authorization?{authorization}:{})}});
  let status;const res={headersSent:false,writeHead(s){status=s;this.headersSent=true},end(){}};
  await runtime.http(req,res);return status;
 }
 assert.equal(await revoke(),403);
 assert.equal(checks,0);
 assert.equal(await revoke('Bearer forged-identity-not-verified'),403);
 assert.equal(checks,1);
 assert.equal(await revoke('Bearer valid-firebase-token'),200);
 assert.equal(checks,2);
});

test('Private owner pilot is explicitly enabled without claiming integration verified',()=>{
 const locked={...env,GOLDY_OAUTH_ENABLED:'false',GOLDY_OAUTH_INTEGRATION_VERIFIED:'false'};
 assert.equal(runtimeConfig(locked),null);
 assert.equal(runtimeConfig({...locked,GOLDY_OAUTH_PILOT_ENABLED:'true'}).pilot,true);
 assert.throws(()=>runtimeConfig({...locked,GOLDY_OAUTH_PILOT_ENABLED:'true',GOLDY_ALLOWED_UID:''}),/incomplete/);
 assert.equal(runtimeConfig({...locked,GOLDY_OAUTH_PILOT_ENABLED:'true',GOLDY_OAUTH_ENABLED:'true'}),null);
});

test('OAuth uses existing verified same-project Firebase config without changing credential storage',()=>{
 const fallback={...env,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'{}',GOLDY_MAIL_SERVICE_ACCOUNT_JSON:env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON};
 assert.equal(runtimeConfig(fallback).key.project_id,'goldy-apps-account');
 const wrong=JSON.parse(env.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON);wrong.project_id='unrelated';
 assert.throws(()=>runtimeConfig({...fallback,GOLDY_MAIL_SERVICE_ACCOUNT_JSON:JSON.stringify(wrong)}),/invalid/);
});
