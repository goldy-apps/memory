import test from 'node:test';
import assert from 'node:assert/strict';
import {createSync} from './mail-sync.mjs';
function fakeDB(){
 const rows=new Map();function ref(id){return {id,get:async()=>snap(id),delete:async()=>rows.delete(id)}}
 function snap(id){return {exists:rows.has(id),data:()=>rows.has(id)?structuredClone(rows.get(id)):undefined,ref:ref(id)}}
 return {rows,collection:()=>({doc:ref,where:(_k,_op,t)=>({orderBy:()=>({limit:n=>({get:async()=>({docs:[...rows].filter(([,v])=>v.dueAt<=t).slice(0,n).map(([id])=>snap(id))})})})})}),runTransaction:async fn=>fn({get:r=>r.get(),set:(r,v)=>rows.set(r.id,structuredClone(v)),update:(r,v)=>rows.set(r.id,{...rows.get(r.id),...structuredClone(v)})})}
}
test('registration verified, first baseline silent, five-minute increment, failed push retained and deduplicated',async()=>{
 const db=fakeDB();let now=1000,active=true,fail=false,cursor=0;const sent=[];
 const sync=createSync({db,clock:()=>now,verify:async b=>b==='valid'?'uid-a':null,active:async()=>active,increment:async(_u,_p,c)=>({cursor:{id:++cursor},count:c&&cursor===2?3:0}),notify:async(_token,m)=>{if(fail)throw Error('transient');sent.push(m)}});
 assert.equal((await sync.register('bad',{provider:'gmail'})).status,401);
 assert.equal((await sync.register('valid',{provider:'fake'})).status,400);
 assert.equal((await sync.register('valid',{provider:'gmail',token:'a'.repeat(48)})).status,200);
 assert.equal((await sync.run()).processed,1);assert.equal(sent.length,0);
 assert.equal((await sync.run()).processed,0);
 now+=300000;fail=true;assert.equal((await sync.run()).failed,1);assert.equal([...db.rows.values()][0].pending,3);
 now+=300000;fail=false;assert.equal((await sync.run()).processed,1);assert.equal(sent.length,1);assert.equal(sent[0].count,3);
 now+=300000;await sync.run();assert.equal(sent.length,1);
 active=false;now+=300000;await sync.run();assert.equal([...db.rows.values()][0].enabled,false);assert.equal([...db.rows.values()][0].token,null);
});
test('clear token, re-register and provider isolation',async()=>{
 const db=fakeDB();const sync=createSync({db,verify:async b=>b,active:async()=>true,increment:async()=>({cursor:{id:1},count:0}),notify:async()=>{}});
 await sync.register('a',{provider:'qq',token:'t'.repeat(32)});await sync.register('b',{provider:'gmail',token:'z'.repeat(32)});
 await sync.register('a',{provider:'qq',clearToken:true});const rows=[...db.rows.values()];assert.equal(rows.find(r=>r.uid==='a').token,null);assert.equal(rows.find(r=>r.uid==='b').token,'z'.repeat(32));
});
