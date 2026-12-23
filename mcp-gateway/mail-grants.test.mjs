import test from 'node:test';
import assert from 'node:assert/strict';
import {createMailGrantStore,GMAIL_READ_SCOPE,isGmailReadScope,mailEncryptionKey} from './mail-grants.mjs';

function fakeDb(){
 const rows=new Map();
 return {rows,collection:name=>({doc:key=>name+':'+key}),runTransaction:fn=>fn({
  get:async key=>({exists:rows.has(key),data:()=>rows.get(key)}),
  set:(key,value)=>rows.set(key,value),
  create:(key,value)=>{if(rows.has(key))throw Error('duplicate');rows.set(key,value)},
  delete:key=>rows.delete(key)
 })};
}
const key=mailEncryptionKey({dedicated:undefined,driveFallback:undefined,serviceAccountJson:'x'.repeat(200)});

test('Gmail grant is encrypted at rest and bound to one Goldy Account UID',async()=>{
 const db=fakeDb(),store=createMailGrantStore(db,key);
 assert.deepEqual(await store.get('uid-a'),{status:'missing'});
 await store.save('uid-a',{refreshToken:'1//refresh-token-value',email:'owner@example.com'});
 const raw=[...db.rows.values()][0];
 assert.equal(raw.ciphertext.includes('refresh-token-value'),false);
 assert.equal(raw.email,'owner@example.com');
 assert.equal(raw.scope,GMAIL_READ_SCOPE);
 const loaded=await store.get('uid-a');
 assert.equal(loaded.status,'active');
 assert.equal(loaded.refreshToken,'1//refresh-token-value');
 assert.equal(loaded.email,'owner@example.com');
 // Another account cannot read the first account's mailbox grant.
 assert.deepEqual(await store.get('uid-b'),{status:'missing'});
 await store.revoke('uid-a');
 assert.deepEqual(await store.get('uid-a'),{status:'revoked'});
});

test('Gmail grant rejects a different encryption key and a tampered row',async()=>{
 const db=fakeDb(),store=createMailGrantStore(db,key);
 await store.save('uid-a',{refreshToken:'1//refresh-token-value',email:'owner@example.com'});
 const other=createMailGrantStore(db,mailEncryptionKey({dedicated:Buffer.alloc(32,7).toString('base64'),serviceAccountJson:undefined}));
 await assert.rejects(()=>other.get('uid-a'));
 const row=[...db.rows.values()][0];
 db.rows.set([...db.rows.keys()][0],{...row,ciphertext:Buffer.from('tampered').toString('base64url')});
 await assert.rejects(()=>store.get('uid-a'));
});

test('Gmail scope check accepts only the read-only Gmail scope',()=>{
 assert.equal(isGmailReadScope(GMAIL_READ_SCOPE),true);
 assert.equal(isGmailReadScope('openid '+GMAIL_READ_SCOPE),true);
 assert.equal(isGmailReadScope('https://www.googleapis.com/auth/gmail.send'),false);
 assert.equal(isGmailReadScope('https://mail.google.com/'),false);
 assert.equal(isGmailReadScope(undefined),false);
});

test('send-scope upgrade preserves the old grant until same-account CAS succeeds',async()=>{
 const db=fakeDb(),store=createMailGrantStore(db,key),email='owner@example.com',scope=GMAIL_READ_SCOPE+' https://www.googleapis.com/auth/gmail.send';
 await store.save('uid-a',{refreshToken:'old-token',email});
 assert.equal(await store.upgrade('uid-a',{refreshToken:'new-token',email,scope},email,'wrong-token'),false);
 assert.equal((await store.get('uid-a')).refreshToken,'old-token');
 assert.equal(await store.upgrade('uid-a',{refreshToken:'new-token',email,scope},email,'old-token'),true);
 assert.equal((await store.get('uid-a')).scope,scope);
 assert.equal((await store.get('uid-a')).refreshToken,'new-token');
 assert.equal(await store.upgrade('uid-a',{refreshToken:'bad-token',email,scope},email,'old-token'),false);
 assert.equal((await store.get('uid-b')).status,'missing');
});
