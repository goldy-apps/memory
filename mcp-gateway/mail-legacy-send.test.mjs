import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {makeQQGateway} from './qq-gateway.mjs';
import {makeSendLedger} from './mail-send-ledger.mjs';
import {createQQTransport} from './qq-mail.mjs';
import {dispatchMailV2} from './tencent-mail-dispatch-v2.mjs';
function dbMock(){const rows=new Map();let queue=Promise.resolve();const snap=k=>({exists:rows.has(k),data:()=>rows.get(k)});return {collection:()=>({doc:k=>({k,get:async()=>snap(k),set:async v=>rows.set(k,{...rows.get(k),...v})})}),runTransaction(fn){const next=queue.then(()=>fn({get:async r=>snap(r.k),set:(r,v)=>rows.set(r.k,v)}));queue=next.catch(()=>{});return next}}}
const input={to:'to@example.com',subject:'Legacy send',text:'Original English'};
const id='12345678-1234-4234-8234-123456789abc';
function rig(provider,{fail=false,missingLedger=false,partial=false,quota=Infinity}={}){
 const email=provider==='qq'?'12345@qq.com':'me@goldyai.top',db=dbMock(),ledger=makeSendLedger(db),calls=[];
 class Imap {on(){} async connect(){} close(){} async list(){return [{specialUse:'\\Sent',path:'Sent'}]} async getMailboxLock(){return {release(){}}} async search(){return [1]}}
 const transport=createQQTransport({provider,sendEnabled:true,ImapFlow:Imap,simpleParser:async()=>({}),createTransport:()=>({async sendMail(x){calls.push(x);await new Promise(r=>setTimeout(r,15));if(fail)throw Error('timeout after submission');return {accepted:partial?[]:(x.envelope?.to||[x.to])}},close(){}})});
 let count=0;const gateway=()=>makeQQGateway({provider,verifyIdentity:async t=>t.startsWith('b.')?'other':'owner',store:{get:async()=>({email,code:'SyntheticCode123'})},limit:async()=>count++<quota,ledger:missingLedger?null:ledger,invoke:async(op,g,v)=>{if(op==='send')return transport.send(g,v);assert.equal(op,'send_v2');return transport.sendV2(g,v)}});
 async function send(g= gateway(),body=input,path='send',auth='a.b.c'){const req=Readable.from([JSON.stringify(body)]);req.url='/mail/'+provider+'/'+path;req.method='POST';req.headers={authorization:'Bearer '+auth};return g(req)}
 return {send,gateway,calls,email,transport};
}
function assertUpgrade(r){
 assert.equal(r.status,409);assert.equal(r.body.code,'legacy_send_upgrade_required');
 assert.equal(r.body.keepDraft,true);assert.equal(r.body.upgradeRequired,true);assert.equal(r.body.retryable,false);
 assert.match(r.body.error,/刷新升级/);assert.match(r.body.error,/草稿已保留/);assert.match(r.body.error,/核查已发送/);
 assert.equal(r.body.receipt,undefined);assert.equal(r.body.status,undefined);
}
for(const provider of ['qq','ali']){
 test(provider+' legacy exact concurrent + sequential + new gateway instance => one SMTP',async()=>{
  const r=rig(provider);const g=r.gateway();
  const all=await Promise.all(Array.from({length:8},()=>r.send(g)));
  assert.equal(r.calls.length,1);assert.equal(all.filter(x=>x.status===200).length,1);for(const x of all.filter(x=>x.status!==200))assertUpgrade(x);
  const later=await r.send(r.gateway());assertUpgrade(later);assert.equal(r.calls.length,1);
  assert.equal(all.find(x=>x.status===200).body.messageId,r.calls[0].messageId);
  assertUpgrade(await r.send(r.gateway(),{...input,to:' to@example.com '}));assert.equal(r.calls.length,1);
 });
 test(provider+' legacy explicit ID and v2 share same ledger; new ID allows intentional identical mail',async()=>{
  const r=rig(provider);await r.send(r.gateway(),{...input,sendId:id});
  const modern={...input,sendId:id,provider,expectedFrom:r.email,attachments:[]};
  const retry=await r.send(r.gateway(),modern,'send-v2');assert.equal(retry.status,200);assert.equal(r.calls.length,1);
  const conflict=await r.send(r.gateway(),{...modern,text:'changed'},'send-v2');assert.equal(conflict.status,409);
  await r.send(r.gateway(),{...modern,sendId:'22345678-1234-4234-8234-123456789abc'},'send-v2');assert.equal(r.calls.length,2);
 });
 test(provider+' unknown acceptance remains locked, no resend; different account isolated',async()=>{
  const r=rig(provider,{fail:true});assert.equal((await r.send()).status,502);assertUpgrade(await r.send());assert.equal(r.calls.length,1);
  await r.send(r.gateway(),input,'send','b.b.c');assert.equal(r.calls.length,2);
 });
 test(provider+' missing ledger and raw relay legacy fail closed',async()=>{
  const r=rig(provider,{missingLedger:true});assert.equal((await r.send()).status,503);assert.equal(r.calls.length,0);
  assert.deepEqual(await dispatchMailV2(r.transport,'send',{email:r.email,code:'SyntheticCode123'},input),{ok:false,error:'unsupported_operation'});assert.equal(r.calls.length,0);
 });
 test(provider+' known no-ID duplicate gets upgrade prompt even after rate limit; new content limited',async()=>{
  const r=rig(provider,{quota:1});assert.equal((await r.send()).status,200);assertUpgrade(await r.send());assert.equal((await r.send(r.gateway(),{...input,text:'different'})).status,429);assert.equal(r.calls.length,1);
 });
 test(provider+' partial receipt replay never sends again',async()=>{
  const r=rig(provider,{partial:true});const one=await r.send(),two=await r.send();assert.equal(one.body.status,'partial');assertUpgrade(two);assert.equal(r.calls.length,1);
  const explicit={...input,sendId:id};const a=await r.send(r.gateway(),explicit),b=await r.send(r.gateway(),explicit);assert.equal(a.body.status,'partial');assert.deepEqual(a.body,b.body);assert.equal(r.calls.length,2);
 });
}
