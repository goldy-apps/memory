// Opt-in, build-time synthetic smoke only. No account tokens, actual email, keys or translation payloads logged.
import {getApps,initializeApp,cert} from 'firebase-admin/app';
import {getFirestore} from 'firebase-admin/firestore';
import {inspectMailServiceAccount} from './mail-runtime.mjs';
import {createTranslator,translatorConfig} from './mail-translate.mjs';
import {createTranslationLimiter} from './mail-translate-runtime.mjs';
const E=process.env;
if(E.GOLDY_MAIL_GOOGLE_TRANSLATION_SMOKE==='true'){
 let code='configuration_missing',upstreamStatus=0,upstreamReason='none';
 try{
  const config=translatorConfig({...E,GOLDY_MAIL_TRANSLATION_ENABLED:'true'});
  const {key}=inspectMailServiceAccount(E);
  if(!config||config.provider!=='google'||!key||E.GOLDY_FIREBASE_PROJECT!=='goldy-apps-account')throw Error();
  const app=getApps().find(x=>x.name==='goldy-mail-translation-smoke')||initializeApp({projectId:'goldy-apps-account',credential:cert(key)},'goldy-mail-translation-smoke');
  const db=getFirestore(app);
  // Use the same monthly and daily reservation path as the actual backend. Fixed synthetic actor, no mailbox grant.
  const uid='internal-goldy-translation-smoke', run=createTranslator({config,verify:async b=>b==='local-smoke'?uid:null,limit:createTranslationLimiter(db,'google'),fetcher:async(...args)=>{const response=await fetch(...args);upstreamStatus=response.status;if(!response.ok){const d=await response.clone().json().catch(()=>({}));const candidates=[...(d.error?.details||[]).map(x=>x?.reason),...(d.error?.errors||[]).map(x=>x?.reason),d.error?.status];upstreamReason=candidates.find(x=>typeof x==='string'&&/^[A-Za-z0-9_]{1,64}$/.test(x))||'unknown';}return response;}});
  for(const [source,target,text] of [['en','zh','Good morning'],['zh','en','早上好']]){
   code='request_failed';
   const r=await run('local-smoke',{consent:true,clicked:true,source,target,texts:[text]});
   if(r.status!==200){code=r.body?.error==='translation_monthly_limit'?'monthly_limit':r.body?.error==='retry_later'?'daily_limit':'request_failed';throw Error()}
   code='unexpected_translation';
   const out=r.body.texts[0];
   if(!out||out===text||!(target==='zh'?/[\u3400-\u9fff]/.test(out):/[a-z]/i.test(out)))throw Error();
  }
  code='passed';
 }catch{}
 console.log('GOLDY_MAIL_GOOGLE_TRANSLATION_SMOKE:'+code+' upstream_status='+upstreamStatus+' reason='+upstreamReason+' standard_key_shape='+(/^AIza[A-Za-z0-9_-]{35}$/.test(String(E.GOLDY_MAIL_GOOGLE_TRANSLATION_API_KEY||'').trim())));
 if(code!=='passed')process.exitCode=1;
}
