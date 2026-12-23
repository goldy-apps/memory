import test from 'node:test';
import assert from 'node:assert/strict';
import {makeSendLedger} from './mail-send-ledger.mjs';
import {executionDigest,signExecution,verifyExecution,createRedeemer} from './mail-relay-execution.mjs';
const key='ab'.repeat(32),uid='test',provider='ali',email='qa@example.test';
const out={sendId:'12345678-1234-4234-8234-123456789abc',provider,expectedFrom:email,to:'test@example.test',subject:'test',text:'test',cc:'',bcc:'',attachments:[]};
function dbMock(){const rows=new Map();let queue=Promise.resolve();const snap=k=>({exists:rows.has(k),data:()=>structuredClone(rows.get(k))});const set=(k,v,opts)=>rows.set(k,opts?.merge?{...rows.get(k),...structuredClone(v)}:structuredClone(v));return {collection:()=>({doc:k=>({k,get:async()=>snap(k),set:async(v,o)=>set(k,v,o)})}),runTransaction(fn){const next=queue.then(()=>fn({get:async r=>snap(r.k),set:(r,v,o)=>set(r.k,v,o)}));queue=next.catch(()=>{});return next}}}
export {dbMock,key,uid,provider,email,out};
test('durable execution: issue once; concurrent redeems across 12 fresh ledgers only one true; replay and re-issue denied',async()=>{
 const db=dbMock(),l=makeSendLedger(db);await l.claim(uid,provider,email,out);
 const ticket=signExecution(key,await l.issue(uid,provider,email,out,executionDigest(provider,'send_v2',email,out)));
 assert(verifyExecution(key,ticket));await assert.rejects(()=>l.issue(uid,provider,email,out,ticket.digest));
 const r=await Promise.all(Array.from({length:12},()=>makeSendLedger(db).redeem(ticket)));assert.equal(r.filter(Boolean).length,1);
 assert.equal(await makeSendLedger(db).redeem(ticket),false);assert.equal((await l.get(uid,provider,email,out.sendId)).execution.state,'redeemed');
});
test('wrong digest, wrong proof, wrong provider, unknown nonce, expired and different intent denied; no consumption on invalid ticket',async()=>{
 let now=Date.now();const db=dbMock(),l=makeSendLedger(db,{now:()=>now});await l.claim(uid,provider,email,out);
 const ticket=signExecution(key,await l.issue(uid,provider,email,out,executionDigest(provider,'send_v2',email,out)));
 for(const altered of [{...ticket,digest:'aa'.repeat(32)},{...ticket,provider:'qq'},{...ticket,nonce:'bb'.repeat(32)},{...ticket,proof:'aa'.repeat(32)}])assert.equal(verifyExecution(key,altered),false);
 assert.equal(await l.redeem({...ticket,digest:'aa'.repeat(32)}),false);
 assert.equal(await l.redeem({...ticket,nonce:'bb'.repeat(32)}),false);
 let requests=0;const redeem=createRedeemer(key,async()=>{requests++;throw Error('lost redeem response')});
 assert.equal(await redeem(ticket,provider,'send_v2',email,{...out,text:'changed'}),false);assert.equal(requests,0);
 assert.equal(await redeem(ticket,provider,'send_v2',email,out),false);assert.equal(requests,1);
 now+=91000;assert.equal(await l.redeem(ticket),false);
 assert.equal((await l.get(uid,provider,email,out.sendId)).execution.state,'issued');
});
