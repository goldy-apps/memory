import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {randomBytes} from 'node:crypto';
import {createQQGrantStore,createQQTransport,validateQQGrant} from './qq-mail.mjs';

const grant={email:'12345@qq.com',code:'syntheticTestCode123'};
const dbMemory=()=>{
 const data=new Map();
 return {data,collection:(name)=>({doc:key=>{
  const path=name+'/'+key;return {get:async()=>({exists:data.has(path),data:()=>data.get(path)}),set:async row=>data.set(path,row),delete:async()=>data.delete(path)};
 }})};
};

test('only accepts QQ addresses, normalizes input, rejects wrong provider',()=>{
 assert.deepEqual(validateQQGrant({email:'12345@QQ.COM ',code:grant.code}),grant);
 assert.throws(()=>validateQQGrant({...grant,email:'12345@gmail.com'}));
 assert.throws(()=>validateQQGrant({...grant,code:' bad code '}));
});
test('grant encrypted, different accounts isolated, copied ciphertext rejected, revoke works',async()=>{
 const db=dbMemory(), store=createQQGrantStore(db,randomBytes(32));
 await store.save('alice',grant);
 const [first]=db.data.values();
 assert(!JSON.stringify(first).includes(grant.code));
 assert(!JSON.stringify(first).includes(grant.email));
 assert.deepEqual(await store.get('alice'),grant);
 assert.equal(await store.get('bob'),null);
 await store.save('alice',grant);
 assert.notEqual(db.data.values().next().value.iv,first.iv);
 await store.save('bob',{...grant,email:'12346@qq.com'});
 const bob=[...db.data.keys()][1]; db.data.set(bob,first);
 await assert.rejects(store.get('bob'),/could not be verified/);
 await store.revoke('alice');
 assert.equal(await store.get('alice'),null);
});

const setup = (options={}) => {
 const calls=[], size=options.size ?? 200;
 const msg={uid:42,envelope:{from:[{address:'1@qq.com'}],to:[{address:'12345@qq.com'}],cc:[{address:'2@qq.com'}],subject:'hi'},size};
 const ImapFlow=class {
  constructor(opts){calls.push(['imap',opts]);this.mailbox={exists:100};}
  on(){} async connect(){if(options.fail)throw new Error(grant.code);}
  close(){calls.push(['closed']);}
  async list(){return [{specialUse:'\\Sent',path:'Sent Messages'}];}
  async getMailboxLock(path,opts){calls.push(['lock',path,opts]);return {release:()=>calls.push(['released'])};}
  async *fetch(range){calls.push(['fetch',range]);yield msg;}
  async fetchOne(id,q,opts){calls.push(['one',id,opts]);return q.source?{source:Buffer.alloc(size,65)}:msg;}
  async download(){calls.push(['download']);return {content:Readable.from([Buffer.from('MIME input')])};}
 };
 const t=createQQTransport({ImapFlow,sendEnabled:options.sendEnabled,createTransport:opts=>{
 calls.push(['smtp',opts]);
 return {verify:async()=>true,sendMail:async x=>{calls.push(['send',x]);return {accepted:options.reject?[]:[x.to]};},close:()=>calls.push(['smtpClosed'])};
 },simpleParser:async()=>options.parsed||({text:'A message',html:'<script>bad</script>',attachments:[{filename:'test.txt',size:10}]})});
 return {calls,t};
};
test('list uses bounded read-only IMAP over TLS, discovers Sent, and closes',async()=>{
 const {calls,t}=setup();
 const list=await t.list(grant,{kind:'sent',limit:3});
 assert.equal(list[0].uid,42);
 assert.equal(calls[0][1].port,993);
 assert.equal(calls[0][1].tls.rejectUnauthorized,true);
 assert.deepEqual(calls[1],['lock','Sent Messages',{readOnly:true}]);
 assert.deepEqual(calls[2],['fetch','98:100']);
 assert.deepEqual(calls.slice(-2),[['released'],['closed']]);
});
test('message read uses UID, returns text, HTML for safe rendering, recipient and attachment metadata',async()=>{
 const {calls,t}=setup();
 const r=await t.read(grant,{uid:42});
 assert.equal(r.text,'A message');
 assert.equal(r.html,'<script>bad</script>');
 assert.equal(r.to,'12345@qq.com');assert.equal(r.cc,'2@qq.com');
 assert.deepEqual(r.attachments,[{index:0,name:'test.txt',size:10,type:'',inline:false,disposition:'attachment'}]);
 assert.deepEqual(calls[2],['one',42,{uid:true}]);
});
test('oversized messages not downloaded; provider exceptions sanitized',async()=>{
 const a=setup({size:7*1024*1024});
 await assert.rejects(a.t.read(grant,{uid:42}),/QQ IMAP operation failed/);
 assert(!a.calls.some(x=>x[0]==='download'));
 const b=setup({fail:true});
 await assert.rejects(b.t.verifyRead(grant),e=>!e.message.includes(grant.code)&&/QQ IMAP/.test(e.message));
 assert.deepEqual(b.calls.at(-1),['closed']);
});
test('SMTP off by default; enabled host forces verified QQ sender and requires acceptance',async()=>{
 const payload={to:'1@qq.com',subject:'Test',text:'Hello'};
 const a=setup();await assert.rejects(a.t.send(grant,payload),/not enabled/);
 assert.equal(a.calls.length,0);
 const b=setup({sendEnabled:true});
 assert.deepEqual(await b.t.send(grant,payload),{status:'accepted',provider:'qq-smtp'});
 assert.equal(b.calls[0][1].port,465);
 assert.equal(b.calls[1][1].from,grant.email);
 const c=setup({sendEnabled:true,reject:true});
 await assert.rejects(c.t.send(grant,payload),/did not confirm/);
});


test('HTML-only QQ message and bounded inline images survive transport',async()=>{const {t}=setup({parsed:{html:'<p>Promotion</p><img src=\"cid:pic\">',attachments:[{cid:'pic',contentType:'image/png',content:Buffer.from('fake'),size:4},{cid:'bad',contentType:'image/svg+xml',content:Buffer.from('bad')}]}});const m=await t.read(grant,{uid:42});assert.equal(m.text,'');assert.match(m.html,/Promotion/);assert.deepEqual(m.inlineImages,[{cid:'pic',mime:'image/png',data:'ZmFrZQ=='}]);});
