import {createHash} from 'node:crypto';
import test from 'node:test';import assert from 'node:assert/strict';
import {createMemoryReplica,checkRecord,initializeMemoryReplica} from './memory-replica.mjs';
function fakeDB(){const data=new Map();const snapshot=k=>({data:()=>data.get(k)});
 const collection=path=>({doc:id=>doc(path+'/'+id),where:(field,cmp,after)=>({orderBy:()=>({limit:n=>({get:async()=>({docs:[...data].filter(([k,v])=>k.startsWith(path+'/')&&k.slice(path.length+1).indexOf('/')<0&&v.seq>after).sort((a,b)=>a[1].seq-b[1].seq).slice(0,n).map(([k])=>snapshot(k))})})})})});
 const doc=path=>({path,get:async()=>snapshot(path),collection:name=>collection(path+'/'+name)});
 const db={collection,async runTransaction(fn){const ops=[];let result=await fn({get:async r=>snapshot(r.path),create:(r,v)=>{if(data.has(r.path))throw Error('exists');ops.push([r.path,v])},set:(r,v)=>ops.push([r.path,v])});for(const [k,v] of ops)data.set(k,structuredClone(v));return result}};
 return {db,data}}
const record={id:'note_1',text:'test only',created:1,updated:1};
test('disabled without verified quota',async()=>assert.equal(await initializeMemoryReplica({GOLDY_MEMORY_REPLICA_ENABLED:'true'}),null));
test('record validation, attachment and size',()=>{assert(checkRecord(record)>0);assert.throws(()=>checkRecord({...record,attachments:[{}]}),/attachment_payload_required/);assert.throws(()=>checkRecord({...record,text:'x'.repeat(200000)}),/record_too_large/);assert.throws(()=>checkRecord({...record,id:'../bad'}),/invalid_record/)});
test('idempotency, conflict, history, tombstone, delta, owner isolation',async()=>{const {db,data}=fakeDB();const sync=createMemoryReplica(db,{capBytes:300000,capWrites:20});
 const req={action:'push',record,base:0,op:'operation_1'};const first=await sync('owner_a',req);assert.equal(first.revision,1);assert.equal((await sync('owner_a',req)).revision,1);
 await assert.rejects(sync('owner_a',{...req,op:'another',record:{...record,text:'changed'}}),/version_conflict/);
 const second=await sync('owner_a',{...req,base:1,op:'operation_2',record:{...record,deleted:true,updated:2}});assert.equal(second.revision,2);
 assert.equal(data.get('goldyMemoryReplicaV1/owner_a/records/note_1/history/1').record.text,'test only');
 const pulled=await sync('owner_a',{action:'pull',after:1});assert.equal(pulled.records[0].record.deleted,true);assert.equal(pulled.cursor,2);
 assert.equal((await sync('owner_a',{action:'pull',after:2})).records.length,0);
 assert.equal((await sync('owner_b',{action:'pull',after:0})).records.length,0);
 const restored=await sync('owner_a',{action:'restore',id:record.id,revision:1,base:2,op:'operation_3',updated:3});assert.equal(restored.revision,3);assert.equal((await sync('owner_a',{action:'pull',after:2})).records[0].record.deleted,false);
});
test('quota refuses write rather than losing history',async()=>{const {db}=fakeDB(),sync=createMemoryReplica(db,{capBytes:200000,capWrites:3});await sync('a',{action:'push',record,op:'one',base:0});await assert.rejects(sync('a',{action:'push',record:{...record,updated:2},op:'two',base:1}),/quota_reached/)});

test('physical write budget spans owners, includes project counter',async()=>{const {db,data}=fakeDB(),sync=createMemoryReplica(db,{capBytes:300000,capWrites:20,projectWrites:6,projectBytes:300000});await sync('a',{action:'push',record,op:'one',base:0});await sync('b',{action:'push',record,op:'two',base:0});assert.equal(data.get('goldyMemoryReplicaBudgetV1/project').writes,6);await assert.rejects(sync('a',{action:'push',record:{...record,updated:2},op:'three',base:1}),/quota_reached/)});

test('inline attachment integrity and retained payload',async()=>{const {db}=fakeDB(),sync=createMemoryReplica(db,{capBytes:300000,capWrites:20});const raw=Buffer.from('small test');const attachment={id:'a1',name:'test.txt',mime:'text/plain',base64:raw.toString('base64'),bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex')};await sync('a',{action:'push',record:{...record,attachments:[attachment]},base:0,op:'file'});assert.equal((await sync('a',{action:'pull'})).records[0].record.attachments[0].base64,attachment.base64);assert.throws(()=>checkRecord({...record,attachments:[{...attachment,bytes:99}]}),/integrity_failed/)});
