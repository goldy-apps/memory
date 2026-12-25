/* Independent Goldy account replica. Only the existing authenticated Firebase project is used. */
(function(root){
'use strict';
const PROJECT='goldy-apps-account', BATCH=48, MAX=192*1024;
const idOK=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const numberOK=v=>Number.isSafeInteger(v)&&v>=0;
const fail=(message,status=503)=>Object.assign(Error(message),{status});
const encode=record=>{if(!record||!idOK(record.id)||typeof record.deleted!=='boolean')throw fail('Invalid official record',400);const value=JSON.stringify(record);if(new TextEncoder().encode(value).length>MAX)throw fail('Official record too large',413);return value};
function decode(snap){
 const d=snap.data();if(!idOK(snap.id)||!numberOK(d?.rev)||d.rev===0||!idOK(d?.op)||typeof d.value!=='string'||new TextEncoder().encode(d.value).length>MAX)throw fail('Invalid official record');
 let record;try{record=JSON.parse(d.value)}catch{throw fail('Invalid official record')}
 if(record?.id!==snap.id||typeof record.deleted!=='boolean')throw fail('Official record ID mismatch');
 return {record,rev:d.rev,op:d.op,value:d.value};
}
function createOfficialReplica({sdk,db,uid,assertAccount}){
 if(!idOK(uid))throw fail('Account unavailable',401);
 const owner=()=>assertAccount();
 const records=sdk.collection(db,'goldyUsersV1',uid,'apps','memory','officialRecordsV1');
 const head=sdk.doc(db,'goldyUsersV1',uid,'apps','memory','officialSyncV1','head');
 const rec=id=>sdk.doc(records,id);
 async function readHead(){owner();const s=await sdk.getDocFromServer(head);owner();if(!s.exists())return 0;const d=s.data();if(!numberOK(d?.seq)||d.seq===0||!idOK(d.id)||!idOK(d.op))throw fail('Invalid official head');return d.seq}
 return {
  async status(){await readHead();return {officialReady:true}},
  async pull(after=0){owner();if(!numberOK(after))throw fail('Invalid official cursor',400);const seq=await readHead();if(seq<after)throw fail('Official history source has changed');if(seq===after)return {records:[],cursor:after,more:false};const q=sdk.query(records,sdk.orderBy('rev','asc'),sdk.startAfter(after),sdk.limit(BATCH+1));const snap=await sdk.getDocsFromServer(q);owner();
   const rows=snap.docs.map(decode),selected=rows.slice(0,BATCH);let cursor=after;
   for(const r of selected){if(r.rev<=cursor)throw fail('Non-monotonic official revision');cursor=r.rev}
   if(!rows.length&&seq>after)throw fail('Official history incomplete');
   const more=rows.length>BATCH||cursor<seq;
   return {records:selected.map(({record,rev,op})=>({record,rev,op})),cursor,more};
  },
  async push(input){owner();const {record,base,op}=input||{};if(!numberOK(base)||!idOK(op))throw fail('Invalid official operation',400);const value=encode(record);
   // An optimistic commit may race a different record's head update. Some SDK /
   // rules combinations report the stale sequence as permission-denied. Retry
   // only after a fresh authorized server read proves the head actually advanced.
   for(let attempt=0;attempt<4;attempt++){let observedSeq;
    try{const result=await sdk.runTransaction(db,async tx=>{owner();const hs=await tx.get(head),rs=await tx.get(rec(record.id));owner();const prior=rs.exists()?decode(rs):null;const seq=hs.exists()?hs.data()?.seq:0;observedSeq=seq;
      if(!numberOK(seq)||seq>=Number.MAX_SAFE_INTEGER||prior&&prior.rev>seq)throw fail('Invalid official sequence');
      if(prior?.op===op){if(prior.value!==value)throw fail('Conflicting replay',409);return {confirmed:true,id:record.id,revision:prior.rev}}
      if((prior?.rev||0)!==base)throw fail('Official revision conflict',409);
      const rev=seq+1;owner();
      tx.set(rec(record.id),{rev,op,value,updatedAt:sdk.serverTimestamp()});
      tx.set(head,{seq:rev,id:record.id,op,updatedAt:sdk.serverTimestamp()});
      return {confirmed:true,id:record.id,revision:rev};
    });owner();return result}
    catch(e){owner();if(e?.code!=='permission-denied'||!numberOK(observedSeq)||attempt===3)throw e;const actual=await readHead();if(actual<=observedSeq)throw e}
   }
   throw fail('Official sync retry exhausted');
  }
 };
}
let sdkPromise;
async function request(input,ownerUid,account,assertAccount){
 assertAccount();const user=account.state(),app=account.officialApp?.();
 if(!user?.emailVerified||user.uid!==ownerUid||app?.options?.projectId!==PROJECT)throw fail('Verified Goldy account required',401);
 sdkPromise??=import('https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js').catch(e=>{sdkPromise=null;throw e});
 const sdk=await sdkPromise;assertAccount();const check=()=>{assertAccount();if(account.state()?.uid!==ownerUid||account.state()?.emailVerified!==true||account.officialApp?.()!==app)throw fail('Account changed',401)};
 const api=createOfficialReplica({sdk,db:sdk.getFirestore(app),uid:ownerUid,assertAccount:check});check();
 if(input.action==='status')return api.status();if(input.action==='pull')return api.pull(input.after);if(input.action==='push')return api.push(input);throw fail('Unsupported official operation',400);
}
const api={createOfficialReplica,request};if(typeof module!=='undefined'&&module.exports)module.exports=api;else root.GoldyMemoryOfficial=api;
})(globalThis);
