import {createHash} from 'node:crypto';
// Goldy account-owned durable replica. No new dependencies. Explicit opt-in pilot only.
const validId=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const maxRecord=192*1024;
const fail=(code,status=400)=>Object.assign(Error(code),{status});
export function checkRecord(record){
 if(!record||!validId(record.id)||typeof record.text!=='string'||!Number.isFinite(record.created)||!Number.isFinite(record.updated))throw fail('invalid_record');
 // Existing Firestore only: bounded, inline, integrity-verified payloads. Never
 // treat metadata-only or external links as complete attachment backups.
 if(record.attachment||record.blob)throw fail('attachments_not_supported',422);
 if(record.attachments!==undefined){
  if(!Array.isArray(record.attachments)||record.attachments.length>8)throw fail('invalid_attachments',422);
  let total=0;const ids=new Set();
  for(const a of record.attachments){if(!a||!validId(a.id)||ids.has(a.id)||typeof a.name!=='string'||a.name.length>255||typeof a.mime!=='string'||typeof a.base64!=='string'||!(/^[A-Za-z0-9+/]*={0,2}$/).test(a.base64)||!(/^[a-f0-9]{64}$/).test(a.sha256||''))throw fail('attachment_payload_required',422);
   const raw=Buffer.from(a.base64,'base64');if(raw.toString('base64')!==a.base64||raw.length!==a.bytes||createHash('sha256').update(raw).digest('hex')!==a.sha256)throw fail('attachment_integrity_failed',422);
   total+=raw.length;ids.add(a.id);
  }if(total>100*1024)throw fail('attachments_too_large',413);
 }
 const bytes=Buffer.byteLength(JSON.stringify(record));
 if(bytes>maxRecord)throw fail('record_too_large',413);
 return bytes;
}
export function createMemoryReplica(db,{capBytes,capWrites=1000,projectWrites=capWrites,projectBytes=capBytes}){
 if(!Number.isSafeInteger(capBytes)||capBytes<maxRecord||!Number.isSafeInteger(capWrites)||capWrites<1||!Number.isSafeInteger(projectBytes)||projectBytes<maxRecord||!Number.isSafeInteger(projectWrites)||projectWrites<1)throw Error('verified quota config required');
 return async function replica(owner,input){
  if(!validId(owner)||!input||typeof input!=='object')throw fail('invalid_request');
  const budget=db.collection('goldyMemoryReplicaBudgetV1').doc('project');
  const root=db.collection('goldyMemoryReplicaV1').doc(owner), rows=root.collection('records');
  if(input.action==='pull'){
   const after=input.after??0;if(!Number.isSafeInteger(after)||after<0)throw fail('invalid_cursor');
   const snap=await rows.where('seq','>',after).orderBy('seq','asc').limit(20).get();
   const records=snap.docs.map(x=>x.data());
   return {records,cursor:records.at(-1)?.seq??after,more:records.length===20,attachments:{inline:true,maxTotalBytes:102400,maxRecordBytes:maxRecord}};
  }
  if(input.action==='history'){
   if(!validId(input.id))throw fail('invalid_record');
   const snap=await rows.doc(input.id).collection('history').orderBy('rev','desc').limit(20).get();
   return {versions:snap.docs.map(x=>{const v=x.data();return {revision:v.rev,updated:v.record.updated,deleted:!!v.record.deleted}})};
  }
  if(input.action==='restore'){
   if(!validId(input.id)||!Number.isSafeInteger(input.revision)||input.revision<1)throw fail('invalid_version');
   const prior=(await rows.doc(input.id).collection('history').doc(String(input.revision)).get()).data();
   if(!prior)throw fail('version_not_found',404);
   input={action:'push',base:input.base,op:input.op,record:{...prior.record,updated:Number.isFinite(input.updated)?input.updated:prior.record.updated,deleted:false}};
  }
  if(input.action!=='push')throw fail('invalid_action');
  const {record,op,base}=input;const bytes=checkRecord(record);
  if(!validId(op)||!Number.isSafeInteger(base)||base<0)throw fail('invalid_version');
  const ref=rows.doc(record.id);
  return db.runTransaction(async tx=>{
   const [metaSnap,priorSnap,budgetSnap]=await Promise.all([tx.get(root),tx.get(ref),tx.get(budget)]);
   const meta=metaSnap.data()||{seq:0,bytes:0,writes:0,day:''},prior=priorSnap.data();
   if(prior?.op===op){if(JSON.stringify(prior.record)!==JSON.stringify(record))throw fail('operation_mismatch',409);return {id:record.id,revision:prior.rev,seq:prior.seq,confirmed:true}}
   if((prior?.rev??0)!==base)throw fail('version_conflict',409);
   const day=new Date().toISOString().slice(0,10),writes=meta.day===day?meta.writes:0;
   // Count old versions as retained; refuse further writes rather than silently prune.
   const global=budgetSnap.data()||{day:'',writes:0,bytes:0};
   const physicalWrites=prior?4:3, globalWrites=global.day===day?global.writes:0;
   const estimatedBytes=2*bytes+16*1024; // Conservative envelope for retained versions, metadata and indexes; not a billing measurement.
   if(meta.bytes+estimatedBytes>capBytes||writes+physicalWrites>capWrites||globalWrites+physicalWrites>projectWrites||global.bytes+estimatedBytes>projectBytes)throw fail('quota_reached',429);
   const next={record,op,rev:base+1,seq:meta.seq+1};
   if(prior)tx.create(ref.collection('history').doc(String(prior.rev)),prior);
   tx.set(ref,next);tx.set(root,{seq:next.seq,bytes:meta.bytes+estimatedBytes,day,writes:writes+physicalWrites});
   tx.set(budget,{day,writes:globalWrites+physicalWrites,bytes:global.bytes+estimatedBytes});
   return {id:record.id,revision:next.rev,seq:next.seq,confirmed:true};
  })
 }
}
export async function initializeMemoryReplica(env){
 if(env.GOLDY_MEMORY_REPLICA_ENABLED!=='true'||env.GOLDY_MEMORY_REPLICA_QUOTA_VERIFIED!=='true')return null;
 const capBytes=Number(env.GOLDY_MEMORY_REPLICA_CAP_BYTES),capWrites=Number(env.GOLDY_MEMORY_REPLICA_DAILY_WRITES);
 const {resolveGoldyServiceAccount}=await import('./drive-link-runtime.mjs');
 const credential=resolveGoldyServiceAccount(env);if(credential.issue!=='none')throw Error('service_account_invalid');
 const [{initializeApp,cert},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/firestore')]);
 const app=initializeApp({projectId:'goldy-apps-account',credential:cert(credential.key)},'goldy-memory-replica');
 const projectWrites=Number(env.GOLDY_MEMORY_REPLICA_PROJECT_WRITES),projectBytes=Number(env.GOLDY_MEMORY_REPLICA_PROJECT_BYTES);if(!Number.isSafeInteger(projectWrites)||projectWrites<4||!Number.isSafeInteger(projectBytes)||projectBytes<maxRecord)throw Error('project budget required');
 return createMemoryReplica(getFirestore(app),{capBytes,capWrites,projectWrites,projectBytes});
}
