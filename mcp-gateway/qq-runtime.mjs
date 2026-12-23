import {verifyExecution} from './mail-relay-execution.mjs';
import {makeSendLedger} from './mail-send-ledger.mjs';
import { getApps,initializeApp,cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { inspectMailServiceAccount } from './mail-runtime.mjs';
import { createQQGrantStore } from './qq-mail.mjs';
import { makeQQGateway,makeQQLimit } from './qq-gateway.mjs';
import { makeRelayBudget } from './mail-relay-budget.mjs';
import { initializeTencentInvoke } from './tencent-mail-client.mjs';

export const initializeQQ=env=>initializeProvider(env,'qq');
export const initializeAli=env=>initializeProvider(env,'ali');
async function initializeProvider(env,provider) {
 if((provider==='qq'?env.GOLDY_QQ_MAIL_ENABLED:env.GOLDY_ALI_MAIL_ENABLED)!=='true')return null;
 const mode=provider==='ali'?'tencent':env.GOLDY_QQ_TRANSPORT||'aws';
 if(!['tencent','aws'].includes(mode))throw Error('Unsupported transport');
 const configuredUid=String(env.GOLDY_QQ_TEST_UID||env.GOLDY_ALLOWED_UID||'').trim();
 const configuredEmail=String(env.GOLDY_QQ_TEST_EMAIL||'').trim().toLowerCase();
 if(!configuredUid&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(configuredEmail))throw new Error('QQ pilot owner is not configured.');
 const project='goldy-apps-account';
 const arn=String(env.GOLDY_QQ_LAMBDA_ARN||'').trim();
 const region=arn.match(/^arn:aws:lambda:(ap-southeast-2):[0-9]{12}:function:goldy-qq-connection-test:[A-Za-z][A-Za-z0-9_-]{0,63}$/)?.[1];
 const raw=String((provider==='qq'?env.GOLDY_QQ_ENCRYPTION_KEY:env.GOLDY_ALI_ENCRYPTION_KEY)||'');
 const bindKey=/^[0-9a-f]{64}$/i.test(raw)?Buffer.from(raw,'hex'):null;
 const {key}=inspectMailServiceAccount(env);
 const accessKeyId=String(env.GOLDY_QQ_AWS_ACCESS_KEY_ID||'').trim(),secretAccessKey=String((env.GOLDY_QQ_AWS_SECRET_V2??env.GOLDY_QQ_AWS_SECRET_ACCESS_KEY)||'').trim();
 if(env.GOLDY_FIREBASE_PROJECT!==project||!key||!bindKey||(mode==='aws'&&(!region||!accessKeyId||!secretAccessKey)))throw new Error('QQ runtime configuration incomplete.');
 const app=getApps().find(x=>x.name==='goldy-mcp-qq')||initializeApp({projectId:project,credential:cert(key)},'goldy-mcp-qq');
 const auth=getAuth(app), db=getFirestore(app);
 // Resolve the explicitly selected, verified Goldy Account to a Firebase UID.
 const selected=configuredEmail?await auth.getUserByEmail(configuredEmail):null;
 if(selected&&(selected.disabled||!selected.emailVerified||(configuredUid&&configuredUid!==selected.uid)))throw Error('QQ pilot owner verification failed.');
 const testerUid=selected?.uid||configuredUid;
 if(!testerUid)throw Error('QQ pilot owner verification failed.');
 const tencent=mode==='tencent'?await initializeTencentInvoke(env,makeRelayBudget(db)):null;
 const aws=mode==='aws'?new LambdaClient({region,maxAttempts:1,credentials:{accessKeyId,secretAccessKey,...(env.GOLDY_QQ_AWS_SESSION_TOKEN?{sessionToken:env.GOLDY_QQ_AWS_SESSION_TOKEN}:{})}}):null;
 const store=createQQGrantStore(db,bindKey,provider);
 const options={
  async verifyIdentity(idToken){
   const claims=await auth.verifyIdToken(idToken,true);
   if(claims.uid!==testerUid||claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project||claims.email_verified!==true)return null;
   const user=await auth.getUser(claims.uid);
   return !user.disabled&&user.emailVerified?user.uid:null;
  },
  diagnostic(event){console.warn('GOLDY_QQ_DIAGNOSTIC',JSON.stringify(event))},
  async invoke(op,grant,input,ticket) {
   if(tencent)return tencent(provider,op,grant,input,ticket);
   let response;try{response=await aws.send(new InvokeCommand({
    FunctionName:arn,InvocationType:'RequestResponse',Payload:Buffer.from(JSON.stringify({op,grant,input}))
   }),{abortSignal:AbortSignal.timeout(28000)});
   }catch(e){throw Object.assign(Error('QQ invocation unavailable'),{code:e?.name==='AbortError'||e?.name==='TimeoutError'?'lambda_timeout':'lambda_transport'})}
   const {Payload,FunctionError}=response;
   if(FunctionError||!Payload)throw Object.assign(Error('QQ invocation failed'),{code:'lambda_function'});
   let r;try{r=JSON.parse(Buffer.from(Payload).toString('utf8'))}catch{throw Object.assign(Error('QQ response invalid'),{code:'lambda_response'})}
   if(r?.ok!==true)throw Object.assign(Error('QQ operation not confirmed'),{code:['qq_auth_failed','qq_timeout','qq_imap_failed','qq_message_missing','qq_message_limit','qq_source_incomplete','qq_mime_failed','qq_cursor_unavailable','unsupported_operation'].includes(r?.error)?r.error:'lambda_response'});
   return r.value;
  },
  store,ledger:makeSendLedger(db),executionKey:mode==='tencent'?env.GOLDY_TENCENT_MAIL_RELAY_KEY:null,allowChunkPull:mode==='tencent'&&env.GOLDY_MAIL_CHUNK_PULL_ENABLED==='true',limit:makeQQLimit(db,Date.now,provider),provider
 };
 const gateway=makeQQGateway(options);
 gateway.redeemExecution=async(ticket)=>mode==='tencent'&&ticket?.provider===provider&&verifyExecution(env.GOLDY_TENCENT_MAIL_RELAY_KEY,ticket)&&await options.ledger.redeem(ticket);
 gateway.increment=async(uid,cursor)=>{if(uid!==testerUid)return {unlinked:true};const grant=await store.get(uid);if(!grant)return {unlinked:true};const r=await options.invoke('increment',grant,cursor?.email===grant.email?cursor:null);return {...r,cursor:{...r.cursor,email:grant.email}}};
 return gateway;
}

