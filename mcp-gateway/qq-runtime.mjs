import { getApps,initializeApp,cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
import { inspectMailServiceAccount } from './mail-runtime.mjs';
import { createQQGrantStore } from './qq-mail.mjs';
import { makeQQGateway,makeQQLimit } from './qq-gateway.mjs';

export async function initializeQQ(env) {
 if(env.GOLDY_QQ_MAIL_ENABLED!=='true')return null;
 const testerUid=String(env.GOLDY_QQ_TEST_UID||env.GOLDY_ALLOWED_UID||'').trim();
 if(!testerUid)throw new Error('QQ pilot owner is not configured.');
 const project='goldy-apps-account';
 const arn=String(env.GOLDY_QQ_LAMBDA_ARN||'').trim();
 const region=arn.match(/^arn:aws:lambda:(ap-southeast-2):[0-9]{12}:function:goldy-qq-connection-test:[A-Za-z][A-Za-z0-9_-]{0,63}$/)?.[1];
 const raw=String(env.GOLDY_QQ_ENCRYPTION_KEY||'');
 const bindKey=/^[0-9a-f]{64}$/i.test(raw)?Buffer.from(raw,'hex'):null;
 const {key}=inspectMailServiceAccount(env);
 const accessKeyId=String(env.GOLDY_QQ_AWS_ACCESS_KEY_ID||'').trim(),secretAccessKey=String((env.GOLDY_QQ_AWS_SECRET_V2??env.GOLDY_QQ_AWS_SECRET_ACCESS_KEY)||'').trim();
 if(env.GOLDY_FIREBASE_PROJECT!==project||!key||!bindKey||!region||!accessKeyId||!secretAccessKey)throw new Error('QQ runtime configuration incomplete.');
 const app=getApps().find(x=>x.name==='goldy-mcp-qq')||initializeApp({projectId:project,credential:cert(key)},'goldy-mcp-qq');
 const auth=getAuth(app), db=getFirestore(app);
 const aws=new LambdaClient({region,maxAttempts:1,credentials:{accessKeyId,secretAccessKey,...(env.GOLDY_QQ_AWS_SESSION_TOKEN?{sessionToken:env.GOLDY_QQ_AWS_SESSION_TOKEN}:{})}});
 return makeQQGateway({
  async verifyIdentity(idToken){
   const claims=await auth.verifyIdToken(idToken,true);
   if(claims.uid!==testerUid||claims.aud!==project||claims.iss!=='https://securetoken.google.com/'+project||claims.email_verified!==true)return null;
   const user=await auth.getUser(claims.uid);
   return !user.disabled&&user.emailVerified?user.uid:null;
  },
  async invoke(op,grant,input) {
   const {Payload,FunctionError}=await aws.send(new InvokeCommand({
    FunctionName:arn,InvocationType:'RequestResponse',Payload:Buffer.from(JSON.stringify({op,grant,input}))
   }),{abortSignal:AbortSignal.timeout(op==='verify'?26000:19000)});
   if(FunctionError||!Payload)throw new Error('QQ function invocation failed');
   const r=JSON.parse(Buffer.from(Payload).toString('utf8'));
   if(r?.ok!==true)throw new Error('QQ operation not confirmed');
   return r.value;
  },
  store:createQQGrantStore(db,bindKey),limit:makeQQLimit(db)
 });
}
