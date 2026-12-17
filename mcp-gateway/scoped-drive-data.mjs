// Shared scoped JSON data service. UID is supplied only after server authentication.
// An app ID selects a data namespace, not an independently authenticated browser app.
// Never accept a Google file ID, parent ID, raw Drive query or access token from callers.
import {createHash,randomUUID} from 'node:crypto';
import {APP_ROOTS,resolveAppRoot} from './app-drive-roots.mjs';
const fields='id,name,mimeType,parents,trashed,appProperties,version,modifiedTime,size';
const recordId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const fileId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,250}$/.test(x);
const JSON_TYPE='application/json';
const hash=x=>createHash('sha256').update(x).digest('hex');
const fail=()=>{throw Error('Scoped Drive operation could not be verified')};
export function makeScopedData({connection,withProvisionLock,fetcher=fetch}){
 if(!connection||!withProvisionLock)fail();
 return async function operate(uid,app,action,body={}){
  if(!Object.hasOwn(APP_ROOTS,app)||!['provision','list','read','create'].includes(action))fail();
  if((action==='read'||action==='create')&&!recordId(body.id))fail();
  // Legacy Memory documents use a separate existing adapter. Do not create a second record format in that folder.
  if(app==='memory'&&action==='create')fail();
  let encoded;
  if(action==='create'){encoded=JSON.stringify({id:body.id,data:body.data});if(!Object.hasOwn(body,'data')||!encoded||Buffer.byteLength(encoded)>262144)fail()}
  const grant=await connection.access(uid),account={uid,ownerKey:hash('uid:'+uid)};
  const call=async(url,opts={})=>{await grant.assertActive();const r=await fetcher(url,{...opts,headers:{...opts.headers,Authorization:'Bearer '+grant.accessToken},redirect:'error',signal:AbortSignal.timeout(15000)});if(!r.ok)fail();const result=await r.json();await grant.assertActive();return result};
  const api=(path,opts)=>call('https://www.googleapis.com/drive/v3/'+path,opts);
  async function list(q,cap=500){
   let cursor='',rows=[],seen=new Set();
   do{const p=new URLSearchParams({q:'trashed = false and ('+q+')',fields:'nextPageToken,incompleteSearch,files('+fields+')',pageSize:'100'});if(cursor)p.set('pageToken',cursor);const r=await api('files?'+p);if(r.incompleteSearch||!Array.isArray(r.files))fail();rows.push(...r.files);cursor=r.nextPageToken||'';if(rows.length>cap||seen.has(cursor)&&cursor)fail();seen.add(cursor)}while(cursor);
   return rows;
  }
  const resolve=(allowCreate=false)=>resolveAppRoot({api,list,account,app,allowCreate});
  if(action==='provision')return withProvisionLock(uid,app,async()=>{await resolve(true);return {app,ready:true}});
  const {root,verifyRoot}=await resolve();
  const tag=app==='memory'?'goldyMemoryRecord':'goldyAppsRecord';
  const ownerTags=app==='memory'?{}:{goldyAppsOwner:account.ownerKey,goldyAppsApp:app};
  const filter="'"+root+"' in parents and mimeType = '"+JSON_TYPE+"'"+Object.entries(ownerTags).map(([k,v])=>" and appProperties has { key='"+k+"' and value='"+v+"' }").join('');
  const verify=async row=>{
   if(!fileId(row.id)||!recordId(row.appProperties?.[tag]))fail();
   await verifyRoot();const f=await api('files/'+row.id+'?fields='+encodeURIComponent(fields));
   if(f.id!==row.id||f.trashed!==false||f.mimeType!==JSON_TYPE||f.parents?.length!==1||f.parents[0]!==root||f.appProperties?.[tag]!==row.appProperties[tag]||Object.entries(ownerTags).some(([k,v])=>f.appProperties?.[k]!==v))fail();
   return f;
  };
  const find=async id=>{await verifyRoot();const rows=await list(filter+" and appProperties has { key='"+tag+"' and value='"+id+"' }",2);if(rows.length>1)fail();return rows[0]?verify(rows[0]):null};
  const read=async f=>{if(Number(f.size)>1048576)fail();const r=await api('files/'+f.id+'?alt=media');if(r?.id!==f.appProperties[tag]||(!Object.hasOwn(r,'data')&&app!=='memory'))fail();const fresh=await verify(f);const revision=String(f.version??f.modifiedTime??'');if(!revision||String(fresh.version??fresh.modifiedTime??'')!==revision)fail();return {id:r.id,revision,data:app==='memory'?r:r.data}};
  if(action==='list'){const rows=await list(filter),records=[],ids=new Set();for(const f of rows){const id=f.appProperties?.[tag];if(!recordId(id)){if(app==='memory')continue;fail()}if(ids.has(id))fail();ids.add(id);const verified=await verify(f);records.push({id,revision:String(verified.version??verified.modifiedTime??'')})}return {app,records}}
  if(action==='read'){const f=await find(body.id);return {app,record:f?await read(f):null}}
  // Immutable creation; explicit future update API must implement revision protection.
  return withProvisionLock(uid,app,async()=>{
   const prior=await find(body.id);
   if(prior){const old=await read(prior);if(JSON.stringify({id:old.id,data:old.data})!==encoded)fail();return {app,record:old,created:false}}
   await verifyRoot();
   const metadata={name:body.id+'.json',mimeType:JSON_TYPE,parents:[root],appProperties:{...ownerTags,[tag]:body.id}};
   const boundary='goldy_'+randomUUID().replaceAll('-','');
   const multipart='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+encoded+'\r\n--'+boundary+'--\r\n';
   const saved=await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{method:'POST',headers:{'Content-Type':'multipart/related; boundary='+boundary},body:multipart});
   const verified=await find(body.id);if(!verified||verified.id!==saved.id)fail();const result=await read(verified);if(JSON.stringify({id:result.id,data:result.data})!==encoded)fail();return {app,record:result,created:true};
  });
 };
}
// Durable exclusive lock. No automatic lock expiry: a crashed operation needs an explicit
// administrative reconciliation so it cannot race an uncertain Google write.
export function makeProvisionLock(db){
 return async(uid,app,fn)=>{
  const ref=db.collection('goldyDriveV1Locks').doc(hash(uid+':'+app)),holder=randomUUID();
  await db.runTransaction(async tx=>{const s=await tx.get(ref);if(s.exists)throw Error('App directory operation already in progress');tx.create(ref,{holder,createdAt:Date.now()})});
  try{return await fn()}finally{await db.runTransaction(async tx=>{const s=await tx.get(ref);if(s.exists&&s.data().holder===holder)tx.delete(ref)})}
 };
}
