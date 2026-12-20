import {test} from 'node:test';
import assert from 'node:assert/strict';
import {makeQQGateway} from './qq-gateway.mjs';
const req={url:'/mail/qq/messages?folder=inbox',method:'GET',headers:{authorization:'Bearer a.b.c'}};
test('diagnostic contains only phase and bounded error category, no submitted grant',async()=>{
 const events=[],grant={email:'private@example.qq.com',code:'fake-secret-not-real'};
 const handler=makeQQGateway({verifyIdentity:async()=> 'fixture',store:{get:async()=>grant},limit:async()=>true,invoke:async()=>{throw Object.assign(Error(grant.code),{code:'lambda_timeout'})},diagnostic:e=>events.push(e)});
 const r=await handler(req);
 assert.equal(r.status,502);assert.equal(events[0].stage,'lambda_list');assert.equal(events[0].category,'lambda_timeout');assert(!JSON.stringify(events).includes(grant.code));assert(!JSON.stringify(events).includes(grant.email));
});
test('existing grant returned without exposing code',async()=>{
 const handler=makeQQGateway({verifyIdentity:async()=> 'fixture',store:{get:async()=>({email:'private@example.qq.com',code:'fake-secret-not-real'})}});
 assert.deepEqual(await handler({...req,url:'/mail/qq/status'}),{status:200,body:{linked:true,email:'private@example.qq.com'}});
});
