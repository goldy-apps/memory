import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync} from 'node:crypto';
import {inspectMailServiceAccount,mailRuntimeStatus} from './mail-runtime.mjs';
const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const valid={type:'service_account',project_id:'goldy-apps-account',client_email:'test@example.invalid',private_key:privateKey.export({type:'pkcs8',format:'pem'})};
test('mail service account supports JSON, quoted JSON, base64, escaped PEM while retaining project check',()=>{
 for(const raw of [JSON.stringify(valid),JSON.stringify(JSON.stringify(valid)),Buffer.from(JSON.stringify(valid)).toString('base64'),JSON.stringify({...valid,private_key:valid.private_key.replaceAll('\n','\\n')})])assert.equal(inspectMailServiceAccount({GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:raw}).issue,'none');
 for(const [raw,issue] of [['bad','invalid_json'],['{}','not_service_account'],[JSON.stringify({...valid,project_id:'other'}),'project_mismatch'],[JSON.stringify({...valid,private_key:'broken'}),'invalid_private_key']])assert.equal(inspectMailServiceAccount({GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:raw}).issue,issue);
});
test('public status contains only reason code and flags, never credential fields; dedicated credential leaves shared one untouched',()=>{
 const s=mailRuntimeStatus({GOLDY_MAIL_SERVICE_ACCOUNT_JSON:JSON.stringify(valid),GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'invalid'});
 assert.equal(s.serviceAccountValid,true);assert.equal(s.serviceAccountIssue,'none');
 assert.ok(!JSON.stringify(s).includes(valid.client_email));assert.ok(!JSON.stringify(s).includes('PRIVATE KEY'));
});
test('dedicated Mail OAuth JSON takes precedence over the Drive pair and requires the exact callback',async()=>{
 const {inspectOAuthClient}=await import('./mail-runtime.mjs');
 const web={web:{client_id:'test.apps.googleusercontent.com',client_secret:'test-only',redirect_uris:['https://goldy-apps-mcp.onrender.com/mail/oauth/callback']}};
 const env={GOLDY_MAIL_OAUTH_CLIENT_JSON:JSON.stringify(web)};
 assert.equal(inspectOAuthClient(env).issue,'none');
 const drive={GOOGLE_CLIENT_ID:'drive.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'drive-only'};
 const before={...drive};
 assert.deepEqual(inspectOAuthClient({...env,...drive}),{clientId:web.web.client_id,clientSecret:web.web.client_secret,issue:'none',source:'mail_dedicated'});
 assert.equal(inspectOAuthClient({...env,GOOGLE_CLIENT_ID:'wrong'}).issue,'none');
 assert.deepEqual(drive,before);
 assert.deepEqual(inspectOAuthClient(drive),{clientId:drive.GOOGLE_CLIENT_ID,clientSecret:drive.GOOGLE_CLIENT_SECRET,issue:'none',source:'legacy_shared'});
 assert.equal(inspectOAuthClient({GOOGLE_CLIENT_ID:'wrong',GOOGLE_CLIENT_SECRET:'drive-only'}).issue,'invalid_client_id');
 for(const bad of ['{','{}',JSON.stringify({web:{...web.web,client_secret:''}}),JSON.stringify({web:{...web.web,redirect_uris:'https://goldy-apps-mcp.onrender.com/mail/oauth/callback'}})]){
  const invalid=inspectOAuthClient({...drive,GOLDY_MAIL_OAUTH_CLIENT_JSON:bad});
  assert.notEqual(invalid.issue,'none');
  assert.equal(invalid.clientSecret,undefined);
 }
 assert.ok(!JSON.stringify(mailRuntimeStatus({...env,...drive})).includes('drive-only'));
 assert.equal(inspectOAuthClient({GOLDY_MAIL_OAUTH_CLIENT_JSON:JSON.stringify({web:{...web.web,redirect_uris:['https://example.invalid']}})}).issue,'redirect_uri_mismatch');
 assert.ok(!JSON.stringify(mailRuntimeStatus(env)).includes('test-only'));
});
