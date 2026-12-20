import test from 'node:test';import assert from 'node:assert/strict';
import {createTranslator,translatorConfig} from './mail-translate.mjs';
test('remote translation requires configured no-cost provider, verified account, consent and limit',async()=>{
 let calls=0;const config=translatorConfig({GOLDY_MAIL_TRANSLATION_ENABLED:'true',GOLDY_MAIL_TRANSLATION_NO_COST_CONFIRMED:'true',GOLDY_MAIL_TRANSLATION_URL:'https://translation.example.invalid/translate'});
 assert.equal(translatorConfig({GOLDY_MAIL_TRANSLATION_ENABLED:'true'}),null);
 const run=createTranslator({config,verify:async b=>b==='valid'?'uid':null,limit:async()=>true,fetcher:async(_u,o)=>{calls++;assert.equal(o.redirect,'error');return {ok:true,json:async()=>({translatedText:['你好']})}}});
 const input={source:'en',target:'zh',texts:['Hello']};
 assert.equal((await run('valid',input)).status,400);assert.equal((await run('wrong',{...input,consent:true})).status,401);assert.equal(calls,0);
 assert.deepEqual((await run('valid',{...input,consent:true})).body,{texts:['你好']});assert.equal(calls,1);
});
