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
