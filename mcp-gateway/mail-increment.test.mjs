import test from 'node:test';import assert from 'node:assert/strict';import {createMailLinkFlow} from './mail-oauth.mjs';import {createQQTransport} from './qq-mail.mjs';
test('Gmail history cursor: baseline, pagination, dedup, invalid_grant never deletes existing grant',async()=>{
 let invalid=false,revokes=0;let now=0;const store={save(){},get:async()=>({status:'active',email:'test@example.invalid',refreshToken:'test-refresh-token'}),revoke:async()=>revokes++};
 const res=(d,status=200)=>({ok:status===200,status,text:async()=>JSON.stringify(d)});
 const flow=createMailLinkFlow({db:{runTransaction(){}},store,clientId:'test',clientSecret:'test',origin:'https://example.invalid',clock:()=>now,verifyIdentity:async()=>({uid:'uid',emailVerified:true}),fetcher:async(u)=>{
  const url=new URL(u);if(url.hostname==='oauth2.googleapis.com')return invalid?res({error:'invalid_grant'},400):res({access_token:'test-access-token',expires_in:60});
  if(url.pathname.endsWith('/profile'))return res({historyId:'100',emailAddress:'test@example.invalid'});
  const a={message:{id:'abcdef123456'}},b={message:{id:'abcdef987654'}};
  return url.searchParams.has('pageToken')?res({historyId:'110',history:[{messagesAdded:[a,b]}]}):res({historyId:'110',history:[{messagesAdded:[a]}],nextPageToken:'p2'});
 }});
 const start=await flow.increment('uid');assert.deepEqual(start,{cursor:{email:'test@example.invalid',id:'100'},count:0});
 assert.equal((await flow.increment('uid',start.cursor)).count,2);
 invalid=true;now=100000;await assert.rejects(flow.increment('uid',start.cursor),{code:'revoked'});assert.equal(revokes,0);
});
test('QQ incremental UID cursor filters IMAP ranges, deduplicates, resets on validity change',async()=>{
 let next=10,validity=1n,searches=[];class Imap{on(){}async connect(){}close(){}async getMailboxLock(){this.mailbox={uidValidity:validity,uidNext:next};return {release(){}}}async search(q,opt){searches.push([q,opt]);return [9,10,10,11,99]}}
 const t=createQQTransport({ImapFlow:Imap});const g={email:'test@qq.com',code:'abcdefghijklmnop'};
 const start=await t.increment(g);assert.equal(start.count,0);assert.equal(start.cursor.next,10);
 next=12;const update=await t.increment(g,start.cursor);assert.equal(update.count,2);assert.deepEqual(searches[0],[{uid:'10:11'},{uid:true}]);
 validity=2n;assert.equal((await t.increment(g,update.cursor)).gap,true);
});
