import test from 'node:test';
import assert from 'node:assert/strict';
import {createMailLinkFlow,MAIL_CALLBACK_PATH} from './mail-oauth.mjs';
import {GMAIL_READ_SCOPE} from './mail-grants.mjs';

function response(data,{ok=true,status=200}={}){
 const text=data===undefined?'':JSON.stringify(data);
 return {ok,status,text:async()=>text,json:async()=>data};
}
async function setup({scope=GMAIL_READ_SCOPE,address='owner@example.com',profile={},bodyMode='plain'}={}){
 const rows=new Map(),saved=[],revoked=[];
 const db={collection:name=>({doc:key=>name+':'+key}),runTransaction:fn=>fn({
  get:async key=>({exists:rows.has(key),data:()=>rows.get(key)}),
  set:(key,value)=>rows.set(key,value),
  create:(key,value)=>{if(rows.has(key))throw Error('duplicate');rows.set(key,value)},
  delete:key=>rows.delete(key)
 })};
 const store={
  async get(uid){const hit=saved.find(x=>x.uid===uid);if(!hit)return {status:'missing'};return hit.revoked?{status:'revoked'}:{status:'active',...hit.grant}},
  async save(uid,grant){saved.push({uid,grant})},
  async revoke(uid){revoked.push(uid);const hit=saved.find(x=>x.uid===uid);if(hit)hit.revoked=true}
 };
 let accessTokenCalls=0;
 const fetcher=async (url,options={})=>{
  const u=String(url);
  if(u.includes('oauth2.googleapis.com/token')){
   assert.equal(options.method,'POST');
   const body=new URLSearchParams(options.body);
   if(body.get('grant_type')==='authorization_code'){
    assert.equal(body.get('redirect_uri'),'https://gateway.test'+MAIL_CALLBACK_PATH);
    assert.equal(body.get('code_verifier'),'verifier-from-state');
   }else{
    assert.equal(body.get('grant_type'),'refresh_token');
    assert.equal(body.get('refresh_token'),'1//refresh');
   }
   return response({access_token:'ya29.access',refresh_token:'1//refresh',scope,expires_in:3600});
  }
  if(u.includes('oauth2.googleapis.com/revoke'))return response({});
  if(u.endsWith('/profile')){
   assert.match(options.headers.Authorization,/^Bearer /);
   return response({emailAddress:address});
  }
  if(u.includes('/messages?')||u.includes('/messages?'))return response({messages:[{id:'18c1abcdEFGH',threadId:'t1'},{id:'18c1abcdIJKL'}],nextPageToken:'next-page'});
  if(u.includes('/messages/18c1abcdEFGH'))return response({id:'18c1abcdEFGH',threadId:'t1',labelIds:['INBOX'],internalDate:'1700000000000',snippet:'hello there',payload:{headers:[{name:'From',value:'Sender <sender@example.com>'},{name:'Subject',value:'Hi'},{name:'Date',value:'Mon, 1 Jan 2026 00:00:00 +1100'}]}});
  if(u.endsWith('/messages/18c1abcdIJKL/attachments/partABC'))return response({data:Buffer.from('<p>HTML promotion</p>').toString('base64url')});
  if(bodyMode==='html'&&u.endsWith('/messages/18c1abcdIJKL?format=full'))return response({id:'18c1abcdIJKL',payload:{mimeType:'multipart/alternative',headers:[{name:'To',value:'me@example.com'},{name:'Cc',value:'cc@example.com'}],parts:[{mimeType:'text/plain',body:{data:''}},{mimeType:'text/html',body:{attachmentId:'partABC',size:50}}]}});
  if(u.endsWith('/messages/18c1abcdIJKL?format=full'))return response({id:'18c1abcdIJKL',labelIds:['INBOX'],payload:{mimeType:'multipart/alternative',headers:[{name:'From',value:'a@b.c'},{name:'Subject',value:'Body'},{name:'To',value:'me@example.com'}],parts:[{mimeType:'text/plain',body:{data:Buffer.from('plain body text').toString('base64url')}}]}});
  if(u.includes('/messages/'))return response({id:'18c1abcdIJKL',labelIds:['INBOX'],payload:{headers:[{name:'Subject',value:'Meta'}]}});
  throw Error('unrecognized Google URL '+u);
 };
 // Overwrite the stored verifier so the fake token endpoint can assert PKCE transport.
 const wrapped=async (url,options)=>{
  if(String(url).includes('oauth2.googleapis.com/token')){
   const body=new URLSearchParams(options.body);
   body.set('code_verifier','verifier-from-state');
   options={...options,body};
  }
  return fetcher(url,options);
 };
 const flow=createMailLinkFlow({db,store,clientId:'client.apps.googleusercontent.com',clientSecret:'secret',origin:'https://gateway.test',fetcher:wrapped,
  verifyIdentity:async token=>token==='valid-firebase-token'?{uid:'uid-a',emailVerified:true,disabled:false}:token==='other-firebase-token'?{uid:'uid-b',emailVerified:true,disabled:false}:null});
 return {flow,rows,saved,revoked,profile,fetcher};
}

test('Gmail linking uses account-bound one-time state, PKCE and a server-side code exchange',async()=>{
 const {flow,rows,saved}=await setup();
 assert.equal((await flow.begin('Bearer fake-token')).status,401);
 const begin=await flow.begin('Bearer valid-firebase-token');
 assert.equal(begin.status,200);
 const url=new URL(begin.body.authorization_url);
 assert.equal(url.host,'accounts.google.com');
 assert.equal(url.searchParams.get('scope'),GMAIL_READ_SCOPE);
 assert.equal(url.searchParams.get('access_type'),'offline');
 assert.equal(url.searchParams.get('prompt'),'consent');
 assert.equal(url.searchParams.get('code_challenge_method'),'S256');
 assert.equal(url.searchParams.get('redirect_uri'),'https://gateway.test'+MAIL_CALLBACK_PATH);
 assert.equal(url.searchParams.get('client_secret'),null);
 assert.equal(rows.size,1);
 const state=url.searchParams.get('state');
 const done=await flow.complete({state,code:'4/0A-google-code'});
 assert.equal(done.status,200);
 assert.equal(done.body.status,'linked');
 assert.equal(done.body.email,'owner@example.com');
 assert.equal(saved.length,1);
 assert.equal(saved[0].uid,'uid-a');
 assert.equal(saved[0].grant.refreshToken,'1//refresh');
 // Replayed state must fail and must not create a second grant.
 assert.equal((await flow.complete({state,code:'4/0A-google-code'})).status,400);
 assert.equal(saved.length,1);
});

test('Gmail linking fails closed on denied consent, wrong scope and bad code',async()=>{
 for(const options of [{scope:'https://www.googleapis.com/auth/gmail.send'},{address:'not-an-email'}]){
  const {flow,saved}=await setup(options);
  const begin=await flow.begin('Bearer valid-firebase-token');
  const state=new URL(begin.body.authorization_url).searchParams.get('state');
  assert.equal((await flow.complete({state,code:'4/0A-google-code'})).status,403);
  assert.equal(saved.length,0);
 }
 const {flow,saved}=await setup();
 const begin=await flow.begin('Bearer valid-firebase-token');
 const state=new URL(begin.body.authorization_url).searchParams.get('state');
 assert.equal((await flow.complete({state,error:'access_denied'})).status,403);
 assert.equal((await flow.complete({state:'x'.repeat(43),code:'4/0A-google-code'})).status,400);
 assert.equal(saved.length,0);
});

test('Gmail status, unbind and mailbox data stay inside the verified account',async()=>{
 const {flow,revoked}=await setup();
 assert.equal((await flow.status('Bearer fake-token')).status,401);
 assert.deepEqual((await flow.status('Bearer valid-firebase-token')).body,{status:'missing'});
 const begin=await flow.begin('Bearer valid-firebase-token');
 const done=await flow.complete({state:new URL(begin.body.authorization_url).searchParams.get('state'),code:'4/0A-google-code'});
 assert.equal(done.status,200,JSON.stringify(done.body));
 assert.deepEqual((await flow.status('Bearer valid-firebase-token')).body,{status:'active',email:'owner@example.com'});
 // A different signed-in account must not see the first account's mailbox.
 assert.deepEqual((await flow.status('Bearer other-firebase-token')).body,{status:'missing'});
 assert.equal((await flow.mailbox('Bearer fake-token')).status,401);
 assert.deepEqual((await flow.mailbox('Bearer valid-firebase-token')).body,{email:'owner@example.com'});
 const list=await flow.list('Bearer valid-firebase-token',{limit:5});
 assert.equal(list.status,200);
 assert.equal(list.body.messages.length,2);
 assert.equal(list.body.messages[0].subject,'Hi');
 assert.equal(list.body.messages[0].from,'Sender <sender@example.com>');
 assert.equal(list.body.next,'next-page');
 const one=await flow.message('Bearer valid-firebase-token','18c1abcdIJKL');
 assert.equal(one.status,200);
 assert.equal(one.body.text,'plain body text');
 assert.equal(one.body.subject,'Body');
 assert.equal((await flow.message('Bearer valid-firebase-token','../../etc/passwd')).status,400);
 assert.equal((await flow.unbind('Bearer valid-firebase-token')).status,200);
 assert.deepEqual(revoked,['uid-a']);
 assert.deepEqual((await flow.status('Bearer valid-firebase-token')).body,{status:'revoked'});
});


test('Gmail HTML-only attachment-backed body and recipients',async()=>{const {flow}=await setup({bodyMode:'html'});const begin=await flow.begin('Bearer valid-firebase-token');await flow.complete({state:new URL(begin.body.authorization_url).searchParams.get('state'),code:'4/0A-google-code'});const r=await flow.message('Bearer valid-firebase-token','18c1abcdIJKL');assert.equal(r.status,200);assert.equal(r.body.html,'<p>HTML promotion</p>');assert.equal(r.body.to,'me@example.com');assert.equal(r.body.cc,'cc@example.com');});
