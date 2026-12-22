import test from 'node:test';import assert from 'node:assert/strict';
import {createMailLinkFlow} from './mail-oauth.mjs';import {createQQTransport} from './qq-mail.mjs';
const result=(d,status=200)=>({ok:status===200,status,text:async()=>JSON.stringify(d)});
test('reader Gmail baseline, label updates, delete, cursor expiry and reconcile; no unauthorized access',async()=>{
 let expired=false,metadata=0;
 const a='abcdef123456',b='abcdef987654';const grant={status:'active',email:'test@example.invalid',refreshToken:'test-refresh-token'};
 const f=createMailLinkFlow({db:{runTransaction(){}},store:{save(){},get:async()=>grant},clientId:'test',clientSecret:'test',origin:'https://example.invalid',verifyIdentity:async t=>t==='abcdefghijklmnopqrst'?{uid:'uid',emailVerified:true}:null,fetcher:async u=>{
  const url=new URL(u);
  if(url.hostname==='oauth2.googleapis.com')return result({access_token:'test-access-token',expires_in:3600});
  if(url.pathname.endsWith('/profile'))return result({historyId:'100'});
  if(url.pathname.endsWith('/history'))return expired?result({},404):url.searchParams.has('pageToken')?result({historyId:'110',history:[{messagesDeleted:[{message:{id:b}}],labelsAdded:[{message:{id:a}}]}]}):result({historyId:'110',nextPageToken:'p2',history:[{messagesAdded:[{message:{id:a}}]}]});
  metadata++;return url.pathname.endsWith(b)?result({},404):result({id:a,labelIds:['TRASH'],payload:{headers:[{name:'Subject',value:'changed'}]}});
 }});
 const auth='Bearer abcdefghijklmnopqrst';
 assert.equal((await f.changes('Bearer wrong')).status,401);
 assert.deepEqual((await f.changes(auth)).body,{cursor:'100',messages:[],removed:[]});
 const d=(await f.changes(auth,{cursor:'100'})).body;assert.equal(d.cursor,'110');assert.deepEqual(d.removed,[b]);assert.equal(d.messages[0].labelIds[0],'TRASH');assert.equal(metadata,2);
 expired=true;assert.deepEqual((await f.changes(auth,{cursor:'100'})).body,{gap:true});
 assert.deepEqual((await f.reconcile(auth,[b])).body.removed,[b]);assert.equal((await f.reconcile(auth,['bad'])).status,400);
});
test('reader QQ baseline, only new UID metadata, deleted UID, validity reset',async()=>{
 let validity=1n,next=4,exists=3,fetches=[];
 class Imap{on(){}async connect(){}close(){}async getMailboxLock(){this.mailbox={uidValidity:validity,uidNext:next,exists};return {release(){}}}
 async *fetch(r){fetches.push(r);for(const id of r==='1:3'?[1,2,3]:r.split(',').map(Number))yield {uid:id,envelope:{subject:'mail '+id},internalDate:new Date(0)}}
 async search(q){return q.uid==='4:5'?[4,5]:[1,3]}
 }
 const t=createQQTransport({ImapFlow:Imap}),g={email:'test@qq.com',code:'abcdefghijklmnop'};
 const a=await t.changes(g,{});assert.deepEqual(a.rows.map(r=>r.uid),[1,2,3]);assert.equal(a.cursor.next,4);
 next=6;const b=await t.changes(g,{cursor:a.cursor,known:[1,2,3]});assert.deepEqual(b.rows.map(r=>r.uid),[4,5]);assert.deepEqual(b.removed,[2]);assert.deepEqual(fetches,['1:3','4,5']);
 validity=2n;const c=await t.changes(g,{cursor:b.cursor,known:[1,3,4,5]});assert.equal(c.gap,true);assert.deepEqual(c.removed,[1,3,4,5]);
});
