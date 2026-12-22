import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriveGrantStore,DRIVE_FILE_SCOPE,driveEncryptionKey,isDriveFileScope} from './drive-grants.mjs';

const fixture={refreshToken:'example-refresh-for-tests',permissionId:'drive-account-a',scope:DRIVE_FILE_SCOPE};
function make(){
 const rows=new Map();
 const db={collection:n=>({doc:k=>n+'/'+k}),runTransaction:fn=>fn({
  get:async k=>({exists:rows.has(k),data:()=>structuredClone(rows.get(k))}),
  set:(k,r)=>rows.set(k,structuredClone(r))
 })};
 return {rows,db,store:createDriveGrantStore(db,Buffer.alloc(32,1))};
}
test('stores an encrypted refresh credential with independent nonce for each save',async()=>{
 const {rows,store,db}=make();
 await store.save('uid-a',fixture);
 const one=[...rows.values()][0];
 assert.ok(!JSON.stringify(one).includes(fixture.refreshToken));
 assert.deepEqual(await store.get('uid-a'),{status:'active',...fixture});
 await store.save('uid-a',fixture);
 assert.notEqual([...rows.values()][0].iv,one.iv);
 const other=createDriveGrantStore(db,Buffer.alloc(32,2));
 await assert.rejects(other.get('uid-a'),/verified/);
});
test('separates UIDs and will not use one UID credential in another record',async()=>{
 const {rows,store}=make();
 await store.save('uid-a',fixture);
 assert.deepEqual(await store.get('uid-b'),{status:'missing'});
 await store.save('uid-b',{...fixture,permissionId:'drive-account-b'});
 const [a,b]=rows.keys();
 rows.set(b,structuredClone(rows.get(a)));
 await assert.rejects(store.get('uid-b'),/verified/);
 assert.equal((await store.get('uid-a')).permissionId,fixture.permissionId);
});
test('rejects full Drive rights or any scope besides drive.file',async()=>{
 const {rows,store}=make();
 for(const scope of ['https://www.googleapis.com/auth/drive',DRIVE_FILE_SCOPE+' email','',DRIVE_FILE_SCOPE+' https://www.googleapis.com/auth/drive.readonly']){
  assert.equal(isDriveFileScope(scope),false);
  await assert.rejects(store.save('uid-a',{...fixture,scope}),/scoped/);
 }
 assert.equal(rows.size,0);
});
test('revocation removes credential and blocks automatic owner import, including prior to first connection',async()=>{
 const {rows,store}=make();
 await store.save('uid-a',fixture);
 await store.save('uid-b',{...fixture,permissionId:'drive-account-b'});
 for(const uid of ['uid-a','uid-c']){
  await store.revoke(uid);
  assert.deepEqual(await store.get(uid),{status:'revoked'});
  assert.equal(await store.save(uid,fixture,{ifMissing:true}),false);
 }
 assert.equal((await store.get('uid-b')).status,'active');
 assert.equal([...rows.values()].filter(r=>r.ciphertext).length,1);
});
test('accepts only supported representations of 32-byte server keys',()=>{
 const key=Buffer.alloc(32,251);
 for(const e of ['base64','base64url','hex'])assert.deepEqual(driveEncryptionKey(key.toString(e)),key);
 for(const v of [null,'abc',Buffer.alloc(31).toString('base64')])assert.throws(()=>driveEncryptionKey(v),/32-byte/);
});

test('root-pinned v2 grants authenticate the folder ID and preserve existing account binding',async()=>{
 const {rows,store}=make();
 await store.save('uid-a',fixture);
 assert.deepEqual(await store.get('uid-a'),{status:'active',...fixture});
 const v2={...fixture,rootId:'existing-memory-root'};
 await store.save('uid-a',v2,{preserveBinding:true});
 assert.deepEqual(await store.get('uid-a'),{status:'active',...v2});
 await assert.rejects(store.save('uid-a',{...v2,rootId:'different'},{preserveBinding:true}),/binding/);
 await assert.rejects(store.save('uid-a',{...v2,permissionId:'other'},{preserveBinding:true}),/binding/);
 await assert.rejects(store.save('uid-a',{...v2,rootId:123}),/scoped/);
 const k=[...rows.keys()][0],old=rows.get(k);
 rows.set(k,{...old,rootId:'different'});
 await assert.rejects(store.get('uid-a'),/verified/);
});
test('pending credential cannot be used as active and promotion requires the exact retained grant',async()=>{
 const {rows,store}=make();
 assert.equal(await store.savePending('uid-a',fixture),true);
 const pending=await store.get('uid-a');
 assert.equal(pending.status,'pending');
 assert.ok(pending.pendingUntil>Date.now());
 assert.ok(!JSON.stringify([...rows.values()]).includes(fixture.refreshToken));
 assert.equal(await store.activatePending('uid-a',{...pending,refreshToken:'different'},'root-a'),false);
 assert.equal(await store.activatePending('uid-a',pending,'root-a'),true);
 assert.deepEqual(await store.get('uid-a'),{status:'active',...fixture,rootId:'root-a'});
 assert.equal(await store.savePending('uid-a',fixture),false);
 assert.equal(await store.activatePending('uid-a',pending,'root-b'),false);
 await store.savePending('uid-b',fixture);
 const b=[...rows.keys()][1],prior=rows.get(b);
 rows.set(b,{...prior,v:1,pendingUntil:undefined});
 await assert.rejects(store.get('uid-b'),/verified/);
});
