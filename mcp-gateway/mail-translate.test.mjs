import test from 'node:test';import assert from 'node:assert/strict';
import {createTranslator,translatorConfig,PRIVATE_TRANSLATION_CONSENT} from './mail-translate.mjs';
test('unverified provider fails closed, including old app consent and arbitrary configured endpoint',async()=>{
 let calls=0,limits=0;const config=translatorConfig({GOLDY_MAIL_TRANSLATION_ENABLED:'true',GOLDY_MAIL_TRANSLATION_NO_COST_CONFIRMED:'true',GOLDY_MAIL_TRANSLATION_URL:'https://translation.example.invalid/translate'});
 assert.equal(config,null);
 const verify=async b=>b==='valid'?'uid':null,limit=async()=>{limits++;return true},fetcher=async()=>{calls++;throw Error('must not call')};
 const input={source:'en',target:'zh',texts:['PRIVATE MAIL SENTINEL'],consent:true,clicked:true,privateDataConsent:PRIVATE_TRANSLATION_CONSENT};
 for(const conf of [config,{provider:'private',url:'https://translation.example.invalid/translate',privateDataVerified:true},{provider:'google',url:'https://translation.example.invalid/translate',privateDataVerified:true}]){
  const run=createTranslator({config:conf,verify,limit,fetcher});assert.equal((await run('valid',input)).status,503);
 }
 assert.equal(calls,0);assert.equal(limits,0);
});

import {billingMonth,reserveTranslationChars} from './mail-translate.mjs';
test('Google budget reserves against the cap and fails closed on invalid counters',()=>{
 assert.equal(billingMonth(new Date('2027-01-01T07:59:59Z')),'2026-12');
 assert.equal(billingMonth(new Date('2027-01-01T08:00:00Z')),'2027-01');
 assert.equal(reserveTranslationChars(399999,1),400000);
 assert.equal(reserveTranslationChars(399999,2),null);
 assert.equal(reserveTranslationChars(undefined,1),null);
});
test('Google requires approved switch, verified account, consent, click and budget',async()=>{
 const env={GOLDY_MAIL_TRANSLATION_PROVIDER:'google',GOLDY_MAIL_TRANSLATION_ENABLED:'true',GOLDY_MAIL_GOOGLE_TRANSLATION_API_KEY:'DUMMY-for-local-tests-only'};
 assert.equal(translatorConfig(env),null);
 assert.equal(translatorConfig({...env,GOLDY_MAIL_GOOGLE_BILLING_APPROVED:'true'}),null);
 const config=translatorConfig({...env,GOLDY_MAIL_GOOGLE_BILLING_APPROVED:'true',GOLDY_MAIL_GOOGLE_TRANSLATION_PRIVACY_VERIFIED:'true'});
 let spent=0,calls=0;
 const run=createTranslator({config,verify:async b=>b==='fake-valid'?'uid':null,limit:async(uid,n)=>{assert.equal(uid,'uid');spent+=n;return spent>4?'monthly':true},fetcher:async(url,o)=>{
  calls++;assert.equal(url,'https://translation.googleapis.com/language/translate/v2');assert.equal(o.redirect,'error');
  assert.equal(o.headers['X-Goog-Api-Key'],env.GOLDY_MAIL_GOOGLE_TRANSLATION_API_KEY);
  assert.deepEqual(JSON.parse(o.body),{q:['Hi😀'],source:'en',target:'zh-CN',format:'text'});
  return {ok:true,json:async()=>({data:{translations:[{translatedText:'你好😀'}]}})};
 }});
 const p={source:'en',target:'zh',texts:['Hi😀']};
 assert.equal((await run('bad',{...p,consent:true,clicked:true})).status,401);
 assert.equal((await run('fake-valid',{...p,clicked:true})).status,400);
 assert.equal((await run('fake-valid',{...p,consent:true})).body.error,'private_translation_opt_in_required');
 assert.equal((await run('fake-valid',{...p,consent:true,clicked:true})).body.error,'private_translation_opt_in_required');
 assert.equal(calls,0);
 assert.deepEqual((await run('fake-valid',{...p,consent:true,clicked:true,privateDataConsent:PRIVATE_TRANSLATION_CONSENT})).body,{texts:['你好😀']});
 assert.equal(spent,3);
 assert.equal((await run('fake-valid',{...p,consent:true,clicked:true,privateDataConsent:PRIVATE_TRANSLATION_CONSENT})).body.error,'translation_monthly_limit');
 assert.equal(calls,1);
});

import {createTranslationLimiter} from './mail-translate-runtime.mjs';
test('transactional quota is shared across users and persists across limiter restart',async()=>{
 const rows=new Map([['goldyMcpMailTranslationUsageV1/2026-12',{characters:399980}]]);
 let tail=Promise.resolve();
 const db={collection:col=>({doc:id=>col+'/'+id}),runTransaction:fn=>{
  const operation=tail.then(async()=>{
   const pending=new Map();let writing=false;
   const result=await fn({get:async key=>{assert.equal(writing,false);const value=rows.get(key);return {exists:rows.has(key),data:()=>value}},set:(key,value)=>{writing=true;pending.set(key,value)}});
   for(const [key,value] of pending)rows.set(key,value);return result;
  });tail=operation.catch(()=>{});return operation;
 }};
 const clock=()=>new Date('2026-12-21T09:00:00Z');
 const a=createTranslationLimiter(db,'google',clock),b=createTranslationLimiter(db,'google',clock);
 const results=await Promise.all(Array.from({length:20},(_,i)=>(i%2?a:b)('user'+i,4)));
 assert.equal(results.filter(r=>r===true).length,5);
 assert.equal(results.filter(r=>r==='monthly').length,15);
 assert.equal(rows.get('goldyMcpMailTranslationUsageV1/2026-12').characters,400000);
 assert.equal(await createTranslationLimiter(db,'google',clock)('new-user',1),'monthly');
 assert.equal(await createTranslationLimiter(db,'google',()=>new Date('2027-01-01T08:00Z'))('new-user',1),true);
 assert.equal(rows.get('goldyMcpMailTranslationUsageV1/2027-01').characters,1);
});
