import test from 'node:test';
import assert from 'node:assert/strict';
import {runtimeConfig,makeRuntime} from './oauth-runtime.mjs';
const env={GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,9).toString('base64'),GOLDY_OAUTH_ENABLED:'true',GOLDY_OAUTH_INTEGRATION_VERIFIED:'true',GOLDY_FIREBASE_PROJECT:'goldy-apps-account',RENDER_EXTERNAL_URL:'https://goldy-apps-mcp.onrender.com',GOLDY_ALLOWED_UID:'uid-a',GOLDY_OAUTH_CLIENT_ID:'chat',GOLDY_OAUTH_REDIRECT_URIS:JSON.stringify(['https://client.test/cb']),GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'goldy-apps-account',type:'service_account',client_email:'test@example.test',private_key:'test-only'})};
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
