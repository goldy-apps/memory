import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {makeQQGateway,makeQQLimit} from './qq-gateway.mjs';
import {handlerFor} from './qq-lambda-handler.mjs';

function req(url,method,body,user='alice'){
 return Object.assign(Readable.from(body?[Buffer.from(JSON.stringify(body))]:[]),{url,method,headers:{authorization:user?'Bearer test.'+user+'.demo':''}});
}
const g={email:'12345@qq.com',code:'testOnlyNotReal123'};
function fixture(){
 const records=new Map(), calls=[];
 const route=makeQQGateway({verifyIdentity:async t=>t.split('.')[1],
  store:{get:async u=>records.get(u),save:async(u,v)=>records.set(u,v),revoke:async u=>records.delete(u)},
  limit:async u=>u!=='blocked',
  invoke:async(op,grant,input)=>{calls.push({op,input,email:grant.email});
    if(op==='verify')return {verified:grant.code===g.code};
    if(op==='send')return {status:'accepted',provider:'qq-smtp'};
    if(op==='list')return [{uid:1,from:'1@qq.com',subject:'Example',date:'2026-12-20T00:00:00Z'}];
    return {text:'body'};
 }});
 return {route,calls,records};
}
test('QQ binds only after provider confirms, credentials never returned',async()=>{
 const {route,records}=fixture();
 assert.equal((await route(req('/mail/qq/bind','POST',{...g,code:'invalidForQQAuth987'}))).status,502);
 assert.equal(records.size,0);
 const r=await route(req('/mail/qq/bind','POST',g));
 assert.deepEqual(r.body,{linked:true,email:g.email});
 assert(!JSON.stringify(r).includes(g.code));
});
test('QQ identity isolation, revocation, and bounded routes',async()=>{
 const {route,calls}=fixture();
 await route(req('/mail/qq/bind','POST',g));
 assert.equal((await route(req('/mail/qq/messages','GET',null,'bob'))).status,409);
 assert.equal((await route(req('/mail/qq/messages','GET',null,''))).status,401);
 assert.equal((await route(req('/mail/qq/messages?folder=trash','GET'))).status,400);
 const sent=(await route(req('/mail/qq/messages?folder=sent','GET'))).body.messages[0];
 assert.deepEqual([sent.id,sent.labelIds],['sent-1',['SENT']]);
 assert.equal((await route(req('/mail/qq/message?uid=1%3A*&folder=inbox','GET'))).status,400);
 assert.equal((await route(req('/mail/qq/send','POST',{to:'2@qq.com',subject:'test',text:'test',from:'spoof@qq.com'}))).status,200);
 assert.equal(Object.hasOwn(calls.at(-1).input,'from'),false);
 await route(req('/mail/qq/unbind','POST',{}));
 assert.equal((await route(req('/mail/qq/send','POST',{to:'2@qq.com',subject:'test',text:'test'}))).status,409);
});
test('per-user operation buckets isolate users and expire',async()=>{
 let ts=0;const db={rows:new Map(),collection(){return {doc:r=>r}},runTransaction(fn){return fn({get:async r=>({exists:this.rows.has(r),data:()=>this.rows.get(r)}),set:(r,v)=>this.rows.set(r,v)});}};
 const limit=makeQQLimit(db,()=>ts);
 assert.equal(await limit('alice','bind'),true);
 assert.equal(await limit('alice','bind'),true);
 assert.equal(await limit('alice','bind'),false);
 assert.equal(await limit('bob','bind'),true);
 ts=60000;assert.equal(await limit('alice','bind'),true);
});
test('private Lambda throws no provider error details back to Render',async()=>{
 const f=handlerFor({verifyRead:async()=>true,verifySend:async()=>true,send:async()=>{throw Error('not-safe-to-log');}});
 assert.deepEqual(await f({op:'verify',grant:g}),{ok:true,value:{verified:true}});
 assert.deepEqual(await f({op:'send',grant:g}),{ok:false,error:'send_not_confirmed'});
 assert.deepEqual(await f({op:'delete',grant:g}),{ok:false,error:'unsupported_operation'});
});