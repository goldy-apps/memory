import {createHash,randomBytes} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
export const validSendId=s=>typeof s==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(s);
export const stableMessageId=(id,email)=>{if(!validSendId(id))throw Error('invalid_send_id');return '<'+id.toLowerCase()+'@'+email.split('@')[1].toLowerCase()+'>'};
// Deterministic compatibility for legacy clients without an explicit send intent.
// No TTL or time bucket: delayed retransmissions must not send again. To send
// the same content intentionally, a modern client must create a new sendId.
export function legacySendId(uid,provider,email,{to,subject,text}){
 const h=hash(JSON.stringify(['goldy-legacy-send-v1',uid,provider,email.toLowerCase(),to,subject,text]));
 return h.slice(0,8)+'-'+h.slice(8,12)+'-5'+h.slice(13,16)+'-8'+h.slice(17,20)+'-'+h.slice(20,32);
}
export function makeSendLedger(db,{now=Date.now}={}){
 const rowKey=(uid,provider,email,id)=>{if(!validSendId(id))throw Error('invalid_send_id');return hash(JSON.stringify([uid,provider,email.toLowerCase(),id.toLowerCase()]));};
 const direct=k=>db.collection('goldyMailSendLedgerV1').doc(k);
 const ref=(...a)=>direct(rowKey(...a));
 return {
  async get(uid,provider,email,id){const s=await ref(uid,provider,email,id).get();return s.exists?s.data():null;},
  async claim(uid,provider,email,out){
   const r=ref(uid,provider,email,out.sendId),fingerprint=hash(JSON.stringify(out));
   return db.runTransaction(async tx=>{const s=await tx.get(r);if(s.exists){const row=s.data();return row.fingerprint===fingerprint?{claimed:false,row}:{claimed:false,row:{status:'conflict'}};}
    tx.set(r,{status:'pending',fingerprint,messageId:stableMessageId(out.sendId,email),createdAt:Date.now()});return {claimed:true};});
  },
  async issue(uid,provider,email,out,digest){
   const key=rowKey(uid,provider,email,out.sendId),r=direct(key),nonce=randomBytes(32).toString('hex'),expires=now()+90000;
   return db.runTransaction(async tx=>{const s=await tx.get(r),v=s.exists?s.data():null;
    if(!v||v.status!=='pending'||v.fingerprint!==hash(JSON.stringify(out))||v.execution)throw Error('execution_not_available');
    tx.set(r,{execution:{nonceHash:hash(nonce),digest,expires,state:'issued',provider}},{merge:true});
    return {provider,rowKey:key,nonce,digest,expires};});
  },
  async redeem(ticket){
   if(!ticket||!/^[a-f0-9]{64}$/.test(ticket.rowKey)||!/^[a-f0-9]{64}$/.test(ticket.nonce))return false;
   const r=direct(ticket.rowKey);return db.runTransaction(async tx=>{const s=await tx.get(r),v=s.exists?s.data():null,x=v?.execution;
    if(v?.status!=='pending'||x?.state!=='issued'||x.nonceHash!==hash(ticket.nonce)||x.provider!==ticket.provider||x.digest!==ticket.digest||x.expires!==ticket.expires||now()>x.expires)return false;
    tx.set(r,{execution:{...x,state:'redeemed',redeemedAt:now()}},{merge:true});return true;});
  },
  async record(uid,provider,email,id,receipt){await ref(uid,provider,email,id).set({status:receipt.status,receipt,updatedAt:Date.now()},{merge:true});}
 };
}
