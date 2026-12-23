// One build-only synthetic QA probe. No runtime/HTTP entry. Remove after run.
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {initializeApp,deleteApp,cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {inspectMailServiceAccount} from './mail-runtime.mjs';
import {makeCamCall} from './tencent-mail-client.mjs';
import {relayKey,seal,open} from './mail-relay-envelope.mjs';
import {makeSendLedger} from './mail-send-ledger.mjs';
import {executionDigest,signExecution} from './mail-relay-execution.mjs';
const TARGET='https://1312579827-2lsl2uvw9n.ap-guangzhou.tencentscf.com/';
const ASSERT=(ok,code)=>{if(!ok)throw Object.assign(Error('qa failed'),{qaCode:code})};
export async function runTicketProbe({env=process.env,db=null,invokeFrame=null}={}){
 const mode=env.GOLDY_QQ_TRANSPORT||'aws';
 const summary={status:'FAIL',reason:'unknown',qqMode:['aws','tencent'].includes(mode)?mode:'unsupported',qqEnabled:env.GOLDY_QQ_MAIL_ENABLED==='true',aliEnabled:env.GOLDY_ALI_MAIL_ENABLED==='true',calls:0,rows:0,qq:false,ali:false};
 let app,ownedDb;
 try{
  ASSERT(String(env.GOLDY_TENCENT_SCF_URL||'').replace(/\/$/,'')!==TARGET.slice(0,-1),'production_target_guard');
  ASSERT(env.GOLDY_FIREBASE_PROJECT==='goldy-apps-account','project_guard');
  if(!db){const {key}=inspectMailServiceAccount(env);ASSERT(key,'service_account_unavailable');app=initializeApp({projectId:'goldy-apps-account',credential:cert(key)},'goldy-relay-ticket-qa-'+randomUUID());ownedDb=getFirestore(app);db=ownedDb;}
  const master=relayKey(env.GOLDY_TENCENT_MAIL_RELAY_KEY);
  const invoke=invokeFrame||makeCamCall({url:TARGET,secretId:env.GOLDY_TENCENT_SCF_SECRET_ID,secretKey:env.GOLDY_TENCENT_SCF_SECRET_KEY,uin:env.GOLDY_TENCENT_SCF_UIN});
  const ledger=makeSendLedger(db);
  // No to/email send fields, sender, text, sendId, or attachment fields in the
  // actual SCF payload. sendV2 validation MUST fail before SMTP is constructed.
  const invalid=Object.freeze({qa:'intentionally_invalid_input_no_smtp'});
  for(const provider of ['qq','ali']){
   const email=provider==='qq'?'00000000000000000000@qq.com':'synthetic-qa-no-account@goldyai.top';
   const uid='goldy-relay-synthetic-qa-'+randomUUID(),out={sendId:randomUUID(),qa:'no_business_record_or_mail'};
   ASSERT(summary.rows<2,'row_limit');ASSERT((await ledger.claim(uid,provider,email,out)).claimed,'claim_failed');summary.rows++;
   const ticket=signExecution(env.GOLDY_TENCENT_MAIL_RELAY_KEY,await ledger.issue(uid,provider,email,out,executionDigest(provider,'send_v2',email,invalid)));
   const payload={provider,op:'send_v2',grant:{email,code:'SyntheticAuthProbe000'},input:invalid,ticket};
   const invokeCheck=async frame=>{ASSERT(summary.calls<12,'call_limit');summary.calls++;const r=await invoke(frame);const reply=open(master,'response',r.frame,{expectId:frame.id});ASSERT(reply?.ok===false&&reply.error==='send_not_confirmed','unexpected_relay_result');};
   await invokeCheck(seal(master,'request',{...payload,input:{qa:'changed_payload_no_smtp'}}));
   await invokeCheck(seal(master,'request',{...payload,ticket:{...ticket,proof:ticket.proof.replace(/^./,x=>x==='a'?'b':'a')}}));
   ASSERT((await ledger.get(uid,provider,email,out.sendId))?.execution?.state==='issued','tamper_consumed');
   const frame=seal(master,'request',payload);
   await Promise.all([invokeCheck(frame),invokeCheck(frame),invokeCheck(frame)]);
   const row=await ledger.get(uid,provider,email,out.sendId);
   ASSERT(row?.execution?.state==='redeemed'&&Number.isSafeInteger(row.execution.redeemedAt),'not_redeemed');
   const at=row.execution.redeemedAt;
   await invokeCheck(seal(master,'request',payload));
   ASSERT((await ledger.get(uid,provider,email,out.sendId))?.execution?.redeemedAt===at,'replay_changed_consumption');
   summary[provider]=true;
  }
  return {...summary,status:'PASS',reason:'none'};
 }catch(e){const allowed=['production_target_guard','project_guard','service_account_unavailable','row_limit','claim_failed','call_limit','unexpected_relay_result','tamper_consumed','not_redeemed','replay_changed_consumption'];return {...summary,reason:allowed.includes(e?.qaCode)?e.qaCode:'isolated_call_or_transaction_failed'};}
 finally{try{if(ownedDb)await ownedDb.terminate();if(app)await deleteApp(app)}catch{}}
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log('GOLDY_TENCENT_V2_TICKET_PROBE:'+JSON.stringify(await runTicketProbe()));
