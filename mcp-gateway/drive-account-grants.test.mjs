import test from 'node:test';
import assert from 'node:assert/strict';
import {createDriveGrantStore,createDriveConnection} from './drive-account-grants.mjs';
import {randomBytes} from 'node:crypto';
function memoryDb(){
 const rows=new Map(),clone=x=>x===undefined?undefined:structuredClone(x),snap=k=>({exists:rows.has(k),data:()=>clone(rows.get(k))});
 const db={rows,collection:name=>({doc:id=>({key:name+'/'+id,get:async()=>snap(name+'/'+id)})}),async runTransaction(fn){
  const pending=[];const tx={get:async r=>snap(r.key),create:(r,v)=>{if(rows.has(r.key))throw Error('exists');pending.push(()=>rows.set(r.key,clone(v)))},set:(r,v)=>pending.push(()=>rows.set(r.key,clone(v))),update:(r,v)=>pending.push(()=>rows.set(r.key,{...rows.get(r.key),...clone(v)}))};
  const result=await fn(tx);pending.forEach(f=>f());return result;
 }};return db;
}
const rnd=()=>randomBytes(32).toString('base64url');
test('encrypted grants are bound to UID; no plaintext secret or cross-account read',async()=>{
 const db=memoryDb(),s=createDriveGrantStore(db,randomBytes(32)),state=rnd(),v=rnd();
 await s.begin('a',state,v,1000);
 await assert.rejects(()=>s.consume('b',state,1001));
 const pending=await s.consume('a',state,1001);assert.equal(pending.verifier,v);
 await assert.rejects(()=>s.consume('a',state,1001));
 const generation=await s.bind('a',pending.generation,'p1','secret-refresh');
 assert.equal((await s.read('a')).refreshToken,'secret-refresh');assert.equal(await s.read('b'),null);
 assert(!JSON.stringify([...db.rows.values()]).includes('secret-refresh'));
 assert(!JSON.stringify([...db.rows.values()]).includes(v));
 await assert.rejects(()=>s.bind('a',null,'p2','different'));
 await s.rotate('a',generation,'secret-refresh','rotated');
 assert.equal(await s.disconnect('a'),'rotated');assert.equal(await s.read('a'),null);assert.equal(await s.matches('a',generation),false);
 await assert.rejects(()=>s.rotate('a',generation,'rotated','later'));
});
test('expired or disconnected pending state cannot be used',async()=>{
 const s=createDriveGrantStore(memoryDb(),randomBytes(32)),a=rnd(),b=rnd();
 await s.begin('a',a,rnd(),0);await assert.rejects(()=>s.consume('a',a,600000));
 await s.begin('a',b,rnd(),1);await s.disconnect('a');await assert.rejects(()=>s.consume('a',b,2));
});
const scope='https://www.googleapis.com/auth/drive.file';
test('OAuth requests use PKCE and offline consent; token refresh and account mismatch checks',async()=>{
 const s=createDriveGrantStore(memoryDb(),randomBytes(32));let identity='p1',grantScope=scope,revoked=false;
 const fetcher=async(url,opts)=>{
  if(url.endsWith('/token'))return {ok:true,json:async()=>({access_token:'access',refresh_token:opts.body.get('grant_type')==='authorization_code'?'refresh':undefined,scope:grantScope})};
  if(url.includes('/about?'))return {ok:true,json:async()=>({user:{permissionId:identity}})};
  if(url.endsWith('/revoke')){revoked=true;return {ok:true}}throw Error('unexpected');
 };
 const c=createDriveConnection({store:s,clientId:'client',clientSecret:'secret',redirectUri:'https://goldy-apps.github.io/drive/oauth-callback.html',fetcher});
 const p=new URL((await c.start('a')).authorizationUrl).searchParams;
 assert.equal(p.get('code_challenge_method'),'S256');assert.equal(p.get('access_type'),'offline');assert.equal(p.get('scope'),scope);
 assert.deepEqual(await c.finish('a',{state:p.get('state'),code:'example'}),{connected:true});
 const access=await c.access('a');assert.equal(access.permissionId,'p1');await access.assertActive();
 identity='different';await assert.rejects(()=>c.access('a'));identity='p1';
 grantScope='https://www.googleapis.com/auth/drive';await assert.rejects(()=>c.access('a'));grantScope=scope;
 assert.deepEqual(await c.disconnect('a'),{connected:false,googleRevoked:true});assert(revoked);
 await assert.rejects(()=>access.assertActive());await assert.rejects(()=>c.access('a'));
});
