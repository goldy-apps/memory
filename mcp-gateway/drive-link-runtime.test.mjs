import test from 'node:test';
import assert from 'node:assert/strict';
import {driveLinkConfig} from './drive-link-runtime.mjs';
const origin='https://goldy-apps-mcp.onrender.com';
const configured={GOLDY_DRIVE_LINK_ENABLED:'true',GOLDY_FIREBASE_PROJECT:'goldy-apps-account',RENDER_EXTERNAL_URL:origin,GOLDY_ALLOWED_UID:'uid-a',GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:JSON.stringify({project_id:'goldy-apps-account',type:'service_account',client_email:'svc@test.invalid',private_key:'test-only'}),GOOGLE_CLIENT_ID:'existing-web-client',GOOGLE_CLIENT_SECRET:'test-only',GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:Buffer.alloc(32,7).toString('base64'),GOLDY_DRIVE_REDIRECT_URI:origin+'/drive/oauth/callback'};
test('Drive consent can remain locked independently of ChatGPT OAuth',()=>{
 assert.equal(driveLinkConfig({}),null);
 assert.equal(driveLinkConfig({...configured,GOLDY_DRIVE_LINK_ENABLED:'false'}),null);
 assert.equal(driveLinkConfig({...configured,GOLDY_OAUTH_ENABLED:'false'}).uid,'uid-a');
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_DRIVE_REDIRECT_URI:'https://wrong.test/drive/oauth/callback'}),/incomplete/);
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_ALLOWED_UID:''}),/incomplete/);
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY:'bad'}),/encryption key/);
 assert.throws(()=>driveLinkConfig({...configured,GOLDY_OAUTH_SERVICE_ACCOUNT_JSON:'{}'}),/service account/);
});
