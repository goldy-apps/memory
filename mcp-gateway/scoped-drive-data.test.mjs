import test from 'node:test';
import {createHash} from 'node:crypto';
import {makeScopedData} from './scoped-drive-data.mjs';
const suite=async(test,makeScopedData,createHash)=>{
 const owner=uid=>createHash('sha256').update('uid:'+uid).digest('hex'),folder='application/vnd.google-apps.folder';
 function fixture(){
  let seq=0,active=true,reads=0,writes=0,moveOnRead=null,updateOnRead=null;const rows=new Map(),contents=new Map();
  function addRoot(app,uid='u1'){const id='root-'+app+'-'+uid;rows.set(id,{id,name:'root',mimeType:folder,parents:['groot'],trashed:false,appProperties:app==='memory'?{goldyMemoryOwner:owner(uid),goldyMemoryRole:'root'}:{goldyAppsOwner:owner(uid),goldyAppsApp:app,goldyAppsRole:'root'}});return id}
  function addRecord(app,id,data,uid='u1'){const fid='f'+(++seq),root='root-'+app+'-'+uid;rows.set(fid,{id:fid,name:id+'.json',mimeType:'application/json',parents:[root],trashed:false,version:'1',size:'100',appProperties:app==='memory'?{goldyMemoryRecord:id}:{goldyAppsOwner:owner(uid),goldyAppsApp:app,goldyAppsRecord:id}});contents.set(fid,app==='memory'?{id,text:data,created:1,updated:1}:{id,data});return fid}
  const clone=x=>JSON.parse(JSON.stringify(x));
  const fetcher=async(url,opts)=>{
   const u=new URL(url),p=u.pathname.split('/').pop(),q=u.searchParams.get('q'),response=x=>({ok:true,json:async()=>clone(x)});
   if(opts.method==='POST'){writes++;if(u.pathname.includes('/upload/')){const parts=opts.body.split('\r\n');const meta=JSON.parse(parts[3]),data=JSON.parse(parts[7]),id='f'+(++seq);rows.set(id,{...meta,id,trashed:false,version:'1',size:'100'});contents.set(id,data);return response({id})}const meta=JSON.parse(opts.body),id='new'+(++seq);rows.set(id,{...meta,id,trashed:false});return response({id})}
   if(p==='root')return response({id:'groot'});
   if(q){const parent=q.match(/'([^']+)' in parents/)?.[1],mime=q.match(/mimeType = '([^']+)'/)?.[1],name=q.match(/ and name = '([^']+)'/)?.[1],tags=[...q.matchAll(/key='([^']+)' and value='([^']+)'/g)];return response({files:[...rows.values()].filter(f=>!f.trashed&&f.parents.includes(parent)&&f.mimeType===mime&&(!name||f.name===name)&&tags.every(m=>f.appProperties?.[m[1]]===m[2]))})}
   const f=rows.get(p);if(!f)return {ok:false};if(u.searchParams.get('alt')==='media'){reads++;if(moveOnRead===p)f.parents=['outside'];if(updateOnRead===p)f.version='2';return response(contents.get(p))}return response(f);
  };
  const operate=makeScopedData({connection:{access:async()=>({accessToken:'fake',assertActive:async()=>{if(!active)throw Error('revoked')}})},withProvisionLock:async(uid,app,fn)=>fn(),fetcher});
  return {rows,addRoot,addRecord,operate,counts:()=>({reads,writes}),revoke:()=>active=false,move:id=>moveOnRead=id,update:id=>updateOnRead=id};
 }
 const eq=(a,b)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error('Assertion mismatch: '+JSON.stringify(a)+' != '+JSON.stringify(b))};
 const rejects=async f=>{let denied=false;try{await f()}catch{denied=true}eq(denied,true)};
 await test('same record ID in separate app roots stays separate',async()=>{const f=fixture();f.addRoot('english');f.addRoot('ledger');f.addRecord('english','same',1);f.addRecord('ledger','same',2);eq((await f.operate('u1','english','read',{id:'same'})).record.data,1);eq((await f.operate('u1','ledger','read',{id:'same'})).record.data,2)});
 await test('another UID root inaccessible',async()=>{const f=fixture();f.addRoot('english','u2');f.addRecord('english','same',2,'u2');await rejects(()=>f.operate('u1','english','read',{id:'same'}));eq(f.counts().reads,0)});
 await test('legacy Memory records read without modification',async()=>{const f=fixture();f.addRoot('memory');f.addRecord('memory','memo','original');eq((await f.operate('u1','memory','read',{id:'memo'})).record.data.text,'original');await rejects(()=>f.operate('u1','memory','create',{id:'memo',data:'changed'}));eq(f.counts().writes,0)});
 await test('root provisioning is explicit and idempotent',async()=>{const f=fixture();await rejects(()=>f.operate('u1','english','list'));eq(f.counts().writes,0);await f.operate('u1','english','provision');await f.operate('u1','english','provision');eq(f.counts().writes,1)});
 await test('new records idempotent; existing data never overwritten',async()=>{const f=fixture();f.addRoot('english');const result=await f.operate('u1','english','create',{id:'first',data:{a:1}});eq(result.created,true);eq((await f.operate('u1','english','create',{id:'first',data:{a:1}})).created,false);await rejects(()=>f.operate('u1','english','create',{id:'first',data:{a:2}}));eq(f.counts().writes,1)});
 await test('move and change during reads detected',async()=>{const f=fixture();f.addRoot('english');const id=f.addRecord('english','first',1);f.move(id);await rejects(()=>f.operate('u1','english','read',{id:'first'}));const g=fixture();g.addRoot('english');g.update(g.addRecord('english','first',1));await rejects(()=>g.operate('u1','english','read',{id:'first'}))});
 await test('revoked grant and unknown app cannot perform operations',async()=>{const f=fixture();f.addRoot('english');f.revoke();await rejects(()=>f.operate('u1','english','list'));await rejects(()=>f.operate('u1','unlisted','provision'));eq(f.counts().writes,0)});
 await test('read ID is not a Google file ID or arbitrary path',async()=>{const f=fixture();f.addRoot('english');const file=f.addRecord('english','real',1);eq((await f.operate('u1','english','read',{id:file})).record,null);await rejects(()=>f.operate('u1','english','read',{id:'../root'}));eq(f.counts().reads,0)});
};
await suite((name,fn)=>test(name,fn),makeScopedData,createHash);
