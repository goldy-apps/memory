// Conservative, shared, transactional preflight across all QQ + Ali requests.
// This app-side estimate is not a guarantee about Tencent's separate invoices.
const BYTES=1500*1000*1000,CALLS=50000;
const reserveBytes=()=>6*1024*1024+65536;
export function makeRelayBudget(db,now=Date.now){
 return async (op,extraBytes=0)=>{
  if(!Number.isSafeInteger(extraBytes)||extraBytes<0||extraBytes>32*1024*1024)throw Error('invalid_relay_extra_bytes');
  const month=new Date(now()+8*3600*1000).toISOString().slice(0,7);
  const doc=db.collection('goldyMcpMailRelayBudgetV1').doc(month),reserve=reserveBytes(op)+extraBytes;
  await db.runTransaction(async tx=>{
   const snap=await tx.get(doc),s=snap.exists?snap.data():{calls:0,bytes:0};
   if(!Number.isSafeInteger(s.calls)||s.calls<0||!Number.isSafeInteger(s.bytes)||s.bytes<0||s.calls>=CALLS||s.bytes+reserve>BYTES)throw Object.assign(Error('mail_relay_budget_limit'),{code:'relay_budget_limit'});
   tx.set(doc,{calls:s.calls+1,bytes:s.bytes+reserve});
  });
  let settled=false;
  return async actual=>{
   if(settled)return;settled=true;
   if(!Number.isSafeInteger(actual)||actual<0)return;
   // Charge at least a transport allowance and never refund failed/unknown requests.
   const used=Math.max(8192,actual+8192)+extraBytes;
   await db.runTransaction(async tx=>{const snap=await tx.get(doc),s=snap.exists?snap.data():null;
    if(!s||!Number.isSafeInteger(s.calls)||!Number.isSafeInteger(s.bytes)||s.bytes<reserve)throw Error('budget_state_invalid');
    tx.set(doc,{calls:s.calls,bytes:s.bytes-reserve+used});
   });
  }
 }
}

