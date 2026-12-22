import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriveLinkFlow,DRIVE_LINK_CALLBACK_PATH} from './drive-oauth-link.mjs';
import {DRIVE_FILE_SCOPE} from './drive-grants.mjs';

async function setup({scope=DRIVE_FILE_SCOPE,identity='account-a',root=true,system=false,allowSystemRoot=false,foreign=false,duplicate=false}={}){
 const rows=new Map(),saved=[];
 const db={collection:name=>({doc:key=>name+':'+key}),runTransaction:fn=>fn({
  get:async key=>({exists:rows.has(key),data:()=>rows.get(key)}),
  create:(key,value)=>{if(rows.has(key))throw Error('duplicate');rows.set(key,value)},
  delete:key=>rows.delete(key)
 })};
 const fetcher=async (url,opts)=>{
  const u=String(url);
  let data;
  if(u.includes('oauth2.googleapis.com/token')){
   assert.equal(opts.method,'POST');
   assert.equal(new URLSearchParams(opts.body).get('redirect_uri'),'https://gateway.test/drive/oauth/callback');
   assert.ok(new URLSearchParams(opts.body).get('code_verifier'));
   data={access_token:'ya29.google-access-token',refresh_token:'1//google-refresh-token',scope};
  }else if(u.includes('/about?'))data={user:{permissionId:identity}};
  else if(u.includes('/files/root?'))data={id:'root-id'};
  else if(u.includes('/files?'))data={files:root?[{id:'memory-root',mimeType:'application/vnd.google-apps.folder',parents:['root-id'],appProperties:{goldyMemoryOwner:'owner-placeholder',goldyMemoryRole:'root'}}]:[]};
  else throw Error('unrecognized Google URL');
  return {ok:true,json:async()=>data};
 };
 // Drive root ownership is checked against the exact SHA-256 of the verified UID.
 const owner=(await import('node:crypto')).createHash('sha256').update('uid:uid-a').digest('hex');
 const wrapped=async(u,o)=>{const r=await fetcher(u,o);if(String(u).includes('/files?')){const x=await r.json();if(x.files?.[0]){if(system)x.files[0].appProperties={goldySystemRole:'app:memory',...(foreign?{goldyMemoryOwner:'bad-owner'}:{})};else x.files[0].appProperties.goldyMemoryOwner=owner;if(duplicate)x.files.push({...x.files[0],id:'second-root'});}return {ok:true,json:async()=>x}}return r};
 const flow=createDriveLinkFlow({db,allowSystemRoot,clientId:'existing-client',clientSecret:'test-secret',origin:'https://gateway.test',verifyIdentity:async token=>token==='valid-firebase-token'?{uid:'uid-a',emailVerified:true,disabled:false}:null,getGrant:async uid=>{assert.equal(uid,'uid-a');return saved.length?{status:'active',refreshToken:'not-for-browser'}:{status:'missing'}},saveGrant:async(uid,grant)=>saved.push({uid,grant}),fetcher:wrapped});
 return {flow,rows,saved};
}
test('Drive link uses authenticated identity, 5-minute one-time state and PKCE',async()=>{
 const {flow,saved,rows}=await setup();
 assert.equal((await flow.begin('Bearer fake-token')).status,401);
 const begin=await flow.begin('Bearer valid-firebase-token');
 assert.equal(begin.status,200);
 const url=new URL(begin.body.authorization_url);
 assert.equal(url.host,'accounts.google.com');
 assert.equal(url.searchParams.get('scope'),DRIVE_FILE_SCOPE);
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 assert.equal(url.searchParams.get('redirect_uri'),'https://gateway.test'+DRIVE_LINK_CALLBACK_PATH);
 assert.equal(rows.size,1);
 const args={state:url.searchParams.get('state'),code:'4/0A-google-auth-code'};
 assert.equal((await flow.complete(args)).status,200);
 assert.equal(saved.length,1);assert.equal(saved[0].uid,'uid-a');
 assert.equal(saved[0].grant.scope,DRIVE_FILE_SCOPE);
 assert.equal((await flow.complete(args)).status,400);
});
test('Drive link rejects wider scope and missing existing root without saving grants',async()=>{
 for(const options of [{scope:'https://www.googleapis.com/auth/drive'},{root:false}]){
  const {flow,saved}=await setup(options);
  const begin=await flow.begin('Bearer valid-firebase-token');
  const state=new URL(begin.body.authorization_url).searchParams.get('state');
  assert.equal((await flow.complete({state,code:'4/google-code'})).status,403);
  assert.equal(saved.length,0);
 }
});
test('Drive link rejects malformed, replayed and denied callbacks',async()=>{
 const {flow,saved}=await setup();
 assert.equal((await flow.complete({state:'bad',code:'4/google-code'})).status,400);
 const start=await flow.begin('Bearer valid-firebase-token');
 const state=new URL(start.body.authorization_url).searchParams.get('state');
 assert.equal((await flow.complete({state,error:'access_denied'})).status,403);
 assert.equal((await flow.complete({state,code:'4/google-code'})).status,400);
 assert.equal(saved.length,0);
});

test('Drive linking status requires a verified account and never returns Google credentials',async()=>{
 const {flow}=await setup();
 assert.equal((await flow.status('Bearer invalid')).status,401);
 let r=await flow.status('Bearer valid-firebase-token');
 assert.equal(r.status,200);
 assert.deepEqual(r.body,{status:'missing'});
 const start=await flow.begin('Bearer valid-firebase-token');
 const state=new URL(start.body.authorization_url).searchParams.get('state');
 assert.equal((await flow.complete({state,code:'4/google-code'})).status,200);
 r=await flow.status('Bearer valid-firebase-token');
 assert.deepEqual(r.body,{status:'active'});
 assert.equal(JSON.stringify(r).includes('not-for-browser'),false);
});

test('owner pilot can link existing system Memory root, not duplicates or foreign owner markers',async()=>{
 for(const [opts,expected,reason] of [
  [{system:true,allowSystemRoot:true},200,null],
  [{system:true},403,'root_identity_mismatch'],
  [{system:true,allowSystemRoot:true,foreign:true},403,'root_identity_mismatch'],
  [{system:true,allowSystemRoot:true,duplicate:true},403,'root_ambiguous'],
  [{root:false,allowSystemRoot:true},403,'root_not_accessible']
 ]){
  const {flow,saved}=await setup(opts);
  const begin=await flow.begin('Bearer valid-firebase-token');
  const result=await flow.complete({state:new URL(begin.body.authorization_url).searchParams.get('state'),code:'4/google-code'});
  assert.equal(result.status,expected);
  if(expected===200){assert.equal(saved[0].grant.rootId,'memory-root');assert.equal(saved.length,1)}
  else{assert.equal(result.body.reason,reason);assert.equal(saved.length,0)}
 }
});
