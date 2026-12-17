import test from 'node:test';
import { APP_ROOTS, resolveAppRoot } from './app-drive-roots.mjs';
const suite=async(test,resolveAppRoot,APP_ROOTS)=>{
 const copy=x=>JSON.parse(JSON.stringify(x)), owner='a'.repeat(64), account={uid:'example',ownerKey:owner},mimeType='application/vnd.google-apps.folder';
 const memory={id:'memory1',name:'Goldy Apps - 魔法记忆',mimeType,parents:['googleRoot'],trashed:false,appProperties:{goldyMemoryOwner:owner,goldyMemoryRole:'root'}};
 function fake(initial=[]){let rows=copy(initial),writes=0;return {get writes(){return writes},rows,api:async(path,opts={})=>{if(path==='files/root?fields=id')return {id:'googleRoot'};if(opts.method==='POST'){let x={...JSON.parse(opts.body),id:'new'+(++writes),trashed:false};rows.push(x);return {id:x.id}}const id=path.split('?')[0].split('/')[1];let x=rows.find(x=>x.id===id);if(!x)throw Error('missing');return copy(x)},list:async q=>rows.filter(x=>!x.trashed&&x.parents.includes('googleRoot')&&[...q.matchAll(/key='([^']+)' and value='([^']+)'/g)].every(m=>x.appProperties?.[m[1]]===m[2])&&(!q.includes("and name = '")||q.includes("and name = '"+x.name+"'"))).map(copy)}}
 function assert(p){if(!p)throw Error('Assertion failed')}
 async function rejects(fn){let failed=false;try{await fn()}catch{failed=true}assert(failed)}
 await test('seven explicit app IDs',async()=>assert(Object.keys(APP_ROOTS).length===7));
 await test('reuse Memory legacy folder without writing',async()=>{let f=fake([memory]);let x=await resolveAppRoot({...f,account,app:'memory'});assert(x.root==='memory1'&&f.writes===0)});
 await test('missing Memory root never recreated',async()=>{let f=fake();await rejects(()=>resolveAppRoot({...f,account,app:'memory',allowCreate:true}));assert(f.writes===0)});
 await test('new app has distinct tagged root',async()=>{let f=fake([memory]);let x=await resolveAppRoot({...f,account,app:'english',allowCreate:true});assert(x.root!=='memory1'&&f.writes===1&&f.rows[1].appProperties.goldyAppsApp==='english')});
 await test('read-only request cannot provision',async()=>{let f=fake();await rejects(()=>resolveAppRoot({...f,account,app:'ledger'}));assert(f.writes===0)});
 await test('duplicate roots fail closed',async()=>{let f=fake([memory,{...memory,id:'memory2'}]);await rejects(()=>resolveAppRoot({...f,account,app:'memory'}));assert(f.writes===0)});
 await test('unverified same-name root not adopted or duplicated',async()=>{let f=fake([{...memory,id:'unknown',name:'Goldy Apps - 魔法英语',appProperties:{}}]);await rejects(()=>resolveAppRoot({...f,account,app:'english',allowCreate:true}));assert(f.writes===0)});
 await test('other owner rejected',async()=>{let f=fake([memory]);await rejects(()=>resolveAppRoot({...f,account:{uid:'different',ownerKey:'b'.repeat(64)},app:'memory'}))});
 await test('moved directory fails subsequent verification',async()=>{let f=fake([memory]);let x=await resolveAppRoot({...f,account,app:'memory'});f.rows[0].parents=['elsewhere'];await rejects(()=>x.verifyRoot())});
 await test('unknown app rejected',async()=>{let f=fake();await rejects(()=>resolveAppRoot({...f,account,app:'unknown',allowCreate:true}));assert(f.writes===0)});
};
await suite((name,fn)=>test(name,fn),resolveAppRoot,APP_ROOTS);
