import {test} from 'node:test';import assert from 'node:assert/strict';
import {makeSendLedger,stableMessageId} from './mail-send-ledger.mjs';
import {stageMailPayload,pullMailPayload,readStageChunk,CHUNK_BYTES,LARGE_ATTACH_BYTES} from './mail-chunk-pull.mjs';
import {validateOutgoing} from './mail-outgoing.mjs';
const id='12345678-1234-4234-8234-123456789abc',email='me@qq.com';
function dbMock(){const rows=new Map();let queue=Promise.resolve();const snap=k=>({exists:rows.has(k),data:()=>rows.get(k)});return {collection:()=>({doc:k=>({k,get:async()=>snap(k),set:async(v)=>rows.set(k,{...rows.get(k),...v})})}),runTransaction(fn){const next=queue.then(()=>fn({get:async r=>snap(r.k),set:(r,v)=>rows.set(r.k,v)}));queue=next.catch(()=>{});return next;}};}
test('Concurrent attempts same scoped ID claim exactly once, retry returns same receipt, other accounts isolated',async()=>{
 const l=makeSendLedger(dbMock()),out={sendId:id,text:'original'};
 const result=await Promise.all(Array.from({length:8},()=>l.claim('u','qq',email,out)));assert.equal(result.filter(x=>x.claimed).length,1);
 assert.equal((await l.claim('u','qq',email,{...out,text:'edited'})).row.status,'conflict');
 assert.equal((await l.get('u','qq',email,id)).status,'pending');
 await l.record('u','qq',email,id,{status:'accepted',messageId:stableMessageId(id,email)});
 assert.equal((await l.claim('u','qq',email,out)).row.receipt.status,'accepted');
 assert.equal(await l.get('v','qq',email,id),null);
 assert.equal((await l.claim('u','ali',email,out)).claimed,true);
});
const size=3*1024*1024+5,attachment={name:'big.bin',type:'application/octet-stream',size,contentBase64:Buffer.alloc(size,0x5a).toString('base64')};
const sample={sendId:id,provider:'qq',expectedFrom:email,to:'to@example.com',subject:'test',text:'Original English',attachments:[attachment]};
function fetcher({tamper=false}={}){return async (url,o)=>{assert(url.startsWith('https://goldy-apps-mcp.onrender.com/mail/relay-chunk/'));let data=readStageChunk(o.headers.Authorization.slice(7),Number(url.split('/').at(-1)));if(!data)return new Response(null,{status:404});if(tamper){data=Buffer.from(data);data[30]^=1}return new Response(data,{headers:{'content-length':String(data.length)}});}}
test('3 MiB attachment only permitted under negotiated cap; chunks reconstruct byte-exact and stay bounded',async()=>{
 assert.throws(()=>validateOutgoing(sample,{provider:'qq',email}));const normalized=validateOutgoing(sample,{provider:'qq',email,maxAttachmentBytes:LARGE_ATTACH_BYTES});
 const s=stageMailPayload(normalized);try{assert(s.descriptor.count>1);assert(s.descriptor.count*CHUNK_BYTES>=s.descriptor.length);
 const result=await pullMailPayload(s.descriptor,{fetcher:fetcher()});assert.deepEqual(result,normalized);
 assert.equal(readStageChunk('0'.repeat(64),0),null);
 await assert.rejects(pullMailPayload({...s.descriptor,sha256:'0'.repeat(64)},{fetcher:fetcher()}));
 }finally{s.release()}assert.equal(readStageChunk(s.descriptor.token,0),null);
});
test('tampered ciphertext rejected before SMTP; token expiry and bounded repeat reads',async()=>{
 let time=1000;const s=stageMailPayload({text:'secret'},{now:()=>time});try{
 await assert.rejects(pullMailPayload(s.descriptor,{fetcher:async (u,o)=>{const b=Buffer.from(readStageChunk(s.descriptor.token,0,time));b[28]^=1;return new Response(b,{headers:{'content-length':String(b.length)}})}}));
 assert(readStageChunk(s.descriptor.token,0,time));assert.equal(readStageChunk(s.descriptor.token,0,time),null);time+=120001;assert.equal(readStageChunk(s.descriptor.token,0,time),null);
 }finally{s.release()}
});

test('10 MiB candidate boundary validates without regex stack overflow, 10 MiB+1 rejected',()=>{
 const max=LARGE_ATTACH_BYTES,a={name:'max.bin',size:max,contentBase64:Buffer.alloc(max).toString('base64')};
 const input={...sample,attachments:[a]};assert.equal(validateOutgoing(input,{provider:'qq',email,maxAttachmentBytes:max}).attachments[0].size,max);
 const tooBig={...a,size:max+1,contentBase64:Buffer.alloc(max+1).toString('base64')};assert.throws(()=>validateOutgoing({...sample,attachments:[tooBig]},{provider:'qq',email,maxAttachmentBytes:max}));
});
