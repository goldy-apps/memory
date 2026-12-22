import test from 'node:test';
import {generateKeyPairSync} from 'node:crypto';
const testPem=generateKeyPairSync('rsa',{modulusLength:2048,privateKeyEncoding:{type:'pkcs8',format:'pem'},publicKeyEncoding:{type:'spki',format:'pem'}}).privateKey;
import assert from 'node:assert/strict';
import {driveLinkConfig,driveLinkDiagnosticCodes,resolveGoldyServiceAccount} from './drive-link-runtime.mjs';
const origin='https://goldy-apps-mcp.onrender.com';
const configured={GOLDY_DRIVE_LINK_ENABLED:'true',GOLDY_FIREBASE_PROJECT:'goldy-apps-account',RENDER_EXTERNAL_URL:origin,GOLDY_ALLOWED_UID:'uid-a',GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'goldy-apps-account',type:'service_account',client_email:'svc@test.invalid',private_key:testPem}),GOOGLE_CLIENT_ID:'example.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'test-only',GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),GOLDY_DRIVE_REDIRECT_URI:origin+'/drive/oauth/callback'};
test('Drive consent can remain locked independently of ChatGPT OAuth',()=>{
 assert.equal(driveLinkConfig({}),null);
 assert.equal(driveLinkConfig({...configured,GOLDY_DRIVE_LINK_ENABLED:'false'}),null);
 assert.equal(driveLinkConfig({...configured,GOLDY_OAUTH_ENABLED:'false'}).uid,'uid-a');
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_DRIVE_REDIRECT_URI:'https://wrong.test/drive/oauth/callback'}),/incomplete/);
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_ALLOWED_UID:''}),/incomplete/);
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:'bad'}),/encryption key/);
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'{}'}),/service account/);
});

test('Dedicated Drive JSON overrides malformed legacy settings without mixing secrets',()=>{
 const env={...configured,GOOGLE_CLIENT_ID:'invalid',GOLDY_DRIVE_OAUTH_CLIENT_JSON:JSON.stringify({web:{client_id:'valid.apps.googleusercontent.com',client_secret:'test-key',redirect_uris:[origin+'/drive/oauth/callback']}})};
 assert.equal(driveLinkConfig(env).clientId,'valid.apps.googleusercontent.com');
 assert.equal(driveLinkConfig(env).clientSecret,'test-key');
 assert.throws(()=>driveLinkConfig({...env,GOLDY_DRIVE_OAUTH_CLIENT_JSON:'{}'}),/redirect_uri_mismatch/);
 assert.throws(()=>driveLinkConfig({...configured,GOOGLE_CLIENT_ID:'invalid'}),/invalid_client_id/);
});

test('Scoped public ID repair reuses only explicitly checked legacy secret',()=>{
 const config={...configured,GOOGLE_CLIENT_ID:'invalid',GOOGLE_CLIENT_SECRET:'GOCSPX-synthetic-only-testABCD',GOLDY_DRIVE_OAUTH_CLIENT_ID:'valid.apps.googleusercontent.com',GOLDY_DRIVE_REUSE_EXISTING_SECRET_SUFFIXES:'["ABCD","WXYZ"]'};
 assert.equal(driveLinkConfig(config).clientId,'valid.apps.googleusercontent.com');
 assert.throws(()=>driveLinkConfig({...config,GOLDY_DRIVE_REUSE_EXISTING_SECRET_SUFFIXES:'["WXYZ"]'}),/existing_secret_unverified/);
 assert.throws(()=>driveLinkConfig({...config,GOOGLE_CLIENT_SECRET:'not-a-google-secretABCD'}),/existing_secret_unverified/);
});

test('Original Google web credentials can be restored without editing a historical JSON download',()=>{
 const web={client_id:'valid.apps.googleusercontent.com',client_secret:'GOCSPX-synthetic-test-onlyABCD',redirect_uris:['https://example.test/original']};
 const cfg={...configured,GOLDY_DRIVE_OAUTH_CLIENT_ID:web.client_id,GOLDY_DRIVE_REUSE_EXISTING_SECRET_SUFFIXES:'["ABCD","WXYZ"]',GOLDY_DRIVE_OAUTH_CLIENT_JSON:JSON.stringify({web})};
 assert.equal(driveLinkConfig(cfg).clientId,web.client_id);
 assert.equal(driveLinkConfig(cfg).clientSecret,web.client_secret);
 assert.throws(()=>driveLinkConfig({...cfg,GOLDY_DRIVE_OAUTH_CLIENT_JSON:JSON.stringify({web:{...web,client_id:'other.apps.googleusercontent.com'}})}),/client_id_mismatch/);
 assert.throws(()=>driveLinkConfig({...cfg,GOLDY_DRIVE_OAUTH_CLIENT_JSON:JSON.stringify({web:{...web,client_secret:'GOCSPX-synthetic-test-onlyZZZZ'}})}),/existing_secret_unverified/);
 assert.throws(()=>driveLinkConfig({...cfg,GOLDY_DRIVE_REDIRECT_URI:'https://example.test/forged'}),/incomplete/);
 assert.throws(()=>driveLinkConfig({...cfg,GOLDY_DRIVE_OAUTH_CLIENT_ID:''}),/redirect_uri_mismatch/);
});

test('private diagnostics report only fixed codes without credential values',()=>{
 const codes=driveLinkDiagnosticCodes({...configured,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'secret-not-json',GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:'private-invalid-key',GOLDY_ALLOWED_UID:''});
 assert.deepEqual(codes,['owner_uid_missing','service_account_invalid_json','drive_encryption_key_invalid']);
 assert.deepEqual(driveLinkDiagnosticCodes(configured),[]);
 assert.ok(!JSON.stringify(codes).includes('secret-not-json'));
});

test('same-project existing Firebase account is reused only when primary is invalid',()=>{
 const fallback={...configured,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'{}',GOLDY_MAIL_SERVICE_ACCOUNT_JSON:configured.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON};
 assert.equal(resolveGoldyServiceAccount(fallback).source,'existing_mail');
 assert.equal(driveLinkConfig(fallback).key.project_id,'goldy-apps-account');
 assert.equal(resolveGoldyServiceAccount({...fallback,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:configured.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON}).source,'oauth');
 const wrong=JSON.parse(configured.GOLDY_OAUTH_SERVICE_ACCOUNT_JSON);wrong.project_id='different';
 assert.throws(()=>driveLinkConfig({...fallback,GOLDY_MAIL_SERVICE_ACCOUNT_JSON:JSON.stringify(wrong)}),/service account/);
});
