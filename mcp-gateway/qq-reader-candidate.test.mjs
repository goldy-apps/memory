import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createQQTransport} from './qq-mail.mjs';
const raw=Buffer.from('From: sender@example.test\r\nTo: receiver@example.test\r\nSubject: Test\r\n\r\nBody');
function fixture(mode='ok'){
 let closed=0,reads=0;
 class ImapFlow{
 on(){} async connect(){} async getMailboxLock(){return{release(){}}} close(){closed++}
 async fetchOne(uid,options){reads++;assert.equal(uid,42);if(options.source)return {source:mode==='short'?raw.subarray(0,5):raw};return mode==='missing'?null:{uid,size:mode==='large'?7*1024*1024:raw.length,envelope:{from:[{address:'sender@example.test'}],to:[{address:'receiver@example.test'}],subject:'Test'},internalDate:new Date()}}
 }
 const t=createQQTransport({ImapFlow,createTransport(){},simpleParser:async bytes=>{assert.deepEqual(bytes,raw);if(mode==='mime')throw Error('fake parser');return {text:'Body',html:'<p>Body</p>',attachments:[]}}});
 return {t,counts:()=>({closed,reads})}
}
const grant={email:'123456@qq.com',code:'abcdefghijklmnop'};
test('full source and recipient',async()=>{const {t,counts}=fixture();let m=await t.read(grant,{uid:42});assert.equal(m.text,'Body');assert.equal(m.to,'receiver@example.test');assert.deepEqual(counts(),{closed:1,reads:2})});
for(const [mode,code] of [['short','qq_source_incomplete'],['missing','qq_message_missing'],['large','qq_message_limit'],['mime','qq_mime_failed']])test(mode,async()=>{const {t,counts}=fixture(mode);await assert.rejects(t.read(grant,{uid:42}),e=>e.code===code);assert.equal(counts().closed,1)});
