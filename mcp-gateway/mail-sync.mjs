// Server-only incremental mailbox poller. No message bodies or authorization codes in registry.
import {createHash,randomUUID} from 'node:crypto';
const hash=s=>createHash('sha256').update(s).digest('hex');
const providers=new Set(['gmail','qq','ali']);
const col='goldyMcpMailSyncV1';
export function createSync({db,verify,active,increment,notify,clock=Date.now,maxAccounts=2}){
 const ref=(uid,p)=>db.collection(col).doc(hash(uid+'|'+p));
 async function account(uid,p){return providers.has(p)&&await active(uid,p)}
 return {
  async register(bearer,{provider,token,lang,disable=false,clearToken=false}={}){
   const uid=await verify(bearer);if(!uid)return {status:401,body:{error:'account_required'}};
   if(!providers.has(provider)||token!==undefined&&(typeof token!=='string'||token.length<20||token.length>4096||/\s/.test(token)))return {status:400,body:{error:'invalid_registration'}};
   const doc=ref(uid,provider);
   if(disable===true){await doc.delete();return {status:200,body:{enabled:false}}}
   if(!await account(uid,provider))return {status:409,body:{error:'not_linked'}};
   await db.runTransaction(async tx=>{
    const snap=await tx.get(doc),old=snap.exists?snap.data():{};
    tx.set(doc,{...old,uid,provider,enabled:true,lang:lang==='en'?'en':'zh',...(clearToken===true?{token:null,pending:0}:token?{token}:{}),dueAt:old.enabled===false?0:old.dueAt||0});
   });
   return {status:200,body:{enabled:true,push:Boolean(token)}};
  },
  async run(){
   // Bounded work; scheduler starts this directly even when Render is asleep.
   const due=await db.collection(col).where('dueAt','<=',clock()).orderBy('dueAt').limit(maxAccounts).get();
   const stats={processed:0,failed:0,gaps:0};
   for(const doc of due.docs){
    const lease=randomUUID(),now=clock();
    const item=await db.runTransaction(async tx=>{
     const snap=await tx.get(doc.ref),r=snap.data();
     if(!snap.exists||!r.enabled||r.dueAt>now||r.leaseUntil>now)return null;
     tx.update(doc.ref,{lease,leaseUntil:now+240000,dueAt:now+290000});return r;
    });
    if(!item)continue;
    const update=patch=>db.runTransaction(async tx=>{
     const snap=await tx.get(doc.ref);
     if(!snap.exists||snap.data().lease!==lease)return false;
     tx.update(doc.ref,patch);return true;
    });
    try{
     if(!await account(item.uid,item.provider)){await update({enabled:false,leaseUntil:0,dueAt:253402300799000,token:null,pending:0});continue}
     const result=await increment(item.uid,item.provider,item.cursor);
     if(result.unlinked){await update({enabled:false,leaseUntil:0,dueAt:253402300799000,token:null,pending:0});continue}
     if(!result.cursor||!Number.isSafeInteger(result.count)||result.count<0)throw Error('invalid_increment');
     const count=(item.pending||0)+result.count;const tag=result.count?hash(JSON.stringify(result.cursor)).slice(0,24):item.tag||'mail';
     if(!await update({cursor:result.cursor,pending:count,tag,lastSuccess:clock(),gap:Boolean(result.gap)}))continue;
     if(result.gap)stats.gaps++;
     // Never notify on first baseline; only generic notification; no address/body.
     if(count&&item.token){
      const current=await doc.ref.get();
      if(current.exists&&current.data().lease===lease&&current.data().token===item.token&&await account(item.uid,item.provider)){
       try{await notify(item.token,{provider:item.provider,lang:item.lang,tag,count});await update({pending:0})}
       catch(e){if(['messaging/registration-token-not-registered','messaging/invalid-registration-token'].includes(e?.code))await update({token:null,pending:0});else throw e}
      }
     }else if(!item.token)await update({pending:0});
     await update({leaseUntil:0});stats.processed++;
    }catch{await update({leaseUntil:0,lastFailure:clock()});stats.failed++}
   }
   return stats;
  }
 };
}
