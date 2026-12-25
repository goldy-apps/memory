'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const {createJMCore}=require('./jm-core/jm-brain.js');
const {createHybridBridge}=require('./jm-core/jm-hybrid-bridge.js');
const Rules=require('./jm-core/jm-rule-engine.js');
function fixture(response){
 const calls=[],writes=[],locals=[];
 const c={learning:{getOwner:()=> 'uid:fixture'},actions:{execute:async(a,p,ctx)=>{writes.push([a,p,ctx]);return {ok:true,rev:9,action:a}}},handleMessage:async(text,ctx)=>{locals.push([text,ctx]);return {ok:true,text:'local fixture'}}};
 const signal=new AbortController().signal,ctx={mode:'gemini-collab',signal},b=createHybridBridge({jmCore:c,initialMode:'gemini-collab',getGeminiAdapter:()=>({send:async req=>{calls.push(req);return {text:typeof response==='function'?response(req):response,model:'fixture-model'}}})});
 return {b,c,calls,writes,locals,signal,ctx};
}
const zhOld='你好！我是 Goldy AI 协作大脑。很高兴为你服务，今天有什么我可以帮你的吗？';
test('real Gemini bridge sends corrected identity and non-repeating natural style, with unchanged uid and signal',async()=>{
 const h=fixture(zhOld),r=await h.b.send('你好',h.ctx);
 assert.equal(r.text,'你好呀！今天想聊些什么？');assert.equal(h.calls.length,1);assert.equal(h.calls[0].uid,'uid:fixture');assert.equal(h.calls[0].signal,h.signal);
 const p=h.calls[0].text;assert.match(p,/名字是 Gemini/);assert.match(p,/Gem 是另一个独立的本地助手/);assert.match(p,/不机械重复自我介绍/);assert.match(p,/使用用户当前消息的语言/);assert.doesNotMatch(p,/Goldy AI 协作大脑/);assert.match(p,/用户：你好$/);assert.equal(h.writes.length,0);assert.equal(h.locals.length,0);assert.equal(r.engine,'gemini');assert.equal(r.model,'fixture-model');
});
test('unwanted intros on bare greetings in both languages: wrong and own names; natural replies kept unchanged',async()=>{
 for(const [input,raw,expected] of [
  ['嗨 Gemini','你好！我是 Gem。很高兴见到你。','你好呀！今天想聊些什么？'],
  ['Hello Gemini','Hello! I’m the Goldy AI collaboration brain. How may I help?','Hi! What would you like to talk about?'],
  ['Hi',"Hi! I'm Gemini. Nice to meet you.",'Hi! What would you like to talk about?'],
  ['晚上好','晚上好！今天过得怎么样？','晚上好！今天过得怎么样？'],
  ['Good morning','Good morning! How has your day started?','Good morning! How has your day started?'],
 ]){const h=fixture(raw);const r=await h.b.send(input,h.ctx);assert.equal(r.text,expected);assert.equal(h.calls.length,1)}
});
test('direct identity questions reliably name Gemini, no mixed names, no extra intro on subsequent ordinary greeting',async()=>{
 const h=fixture('我是 Gem / Goldy AI 协作大脑。');
 for(const [q,expected] of [['你是谁？','我是 Gemini。'],['你叫什么名字？','我是 Gemini。'],['你是 Gem 还是 Gemini？','我是 Gemini。'],['What’s your name?','I’m Gemini.'],['Are you Gemini or Gem?','I’m Gemini.']])assert.equal((await h.b.send(q,h.ctx)).text,expected);
 assert.equal((await h.b.send('你好',h.ctx)).text,'你好呀！今天想聊些什么？');assert.equal(h.calls.length,6);assert.equal(h.writes.length,0);
});
test('Gem local greeting and own identity work without selecting Gemini or any model',async()=>{
 let remote=0;const core=createJMCore({owner:'fixture-local',modelConfig:{runtime:'none'},memoryActions:{execute:async()=>{throw Error('unexpected write')}}});const b=createHybridBridge({jmCore:core,getGeminiAdapter:()=>{remote++;throw Error('no remote in Gem')}});
 for(const q of ['你好','Hi']){const r=await b.send(q,{mode:'autonomous'});assert.doesNotMatch(r.text,/我是|I’m|I am|Gemini|协作大脑/);assert.equal(r.hybridMode,'autonomous')}
 for(const q of ['你是谁？','你叫什么名字？','你是 Gemini 还是 Gem？','What’s your name?','Are you Gem or Gemini?']){const r=await b.send(q,{mode:'autonomous'});assert.match(r.text,/Gem(?:[,，\s])/);assert.doesNotMatch(r.text,/Gemini|协作大脑/);assert.equal(r.hybridMode,'autonomous')}
 assert.equal(remote,0);
});
test('ordinary answer, quote, writing request and tool results not rewritten by greeting/identity guard',async()=>{
 const raw='The line “I’m Gem” is requested quoted material. Keep it as it is.';
 for(const q of ['Write a short conversation where someone says their name is Gem.','Hello, translate the following quote: “I am Gem”','解释“我是 Gem”这句话'])assert.equal((await fixture(raw).b.send(q,{mode:'gemini-collab'})).text,raw);
 const h=fixture(JSON.stringify({action:'create_note',params:{text:'test'},reply:'Saved the supplied note.'}));
 const r=await h.b.send('create note: test',h.ctx);assert.equal(r.text,'Saved the supplied note.');assert.equal(h.writes.length,1);assert.equal(r.engine,'gemini+jm-local');
 const bad=fixture(JSON.stringify({action:'create_note',params:{text:'test'},reply:zhOld}));const result=await bad.b.send('你好',bad.ctx);assert.equal(bad.writes.length,0);assert.match(result.text,/未写入/);assert.equal(result.actionResult,null);
});
test('unbound or empty provider is honest, never fabricates Gemini answer or switches routing',async()=>{
 const core={actions:{execute(){throw Error('unexpected')}},handleMessage(){throw Error('unexpected local fallback')},learning:{getOwner:()=> 'fixture'}};
 const b=createHybridBridge({jmCore:core,initialMode:'gemini-collab',getGeminiAdapter:()=>null});
 for(const q of ['你好','Hello','你是谁？']){const r=await b.send(q);assert.equal(r.ok,false);assert.equal(r.isLLM,false);assert.match(r.text,/Gemini/);assert.equal(b.getMode(),'gemini-collab');}
 for(const q of ['你好','Hello']){const h=fixture('');const r=await h.b.send(q,h.ctx);assert.equal(r.ok,false);assert.doesNotMatch(r.text,/我是|I’m Gemini|协作大脑/)}
});
test('neutral initial welcome does not wrongly speak for Gem or Gemini; mode labels retained; exact cache refs matched',()=>{
 const html=fs.readFileSync('index.html','utf8'),gem=fs.readFileSync('jm/gem.js','utf8'),g=fs.readFileSync('jm/index.html','utf8'),sw=fs.readFileSync('launch-sw.js','utf8');
 assert.match(g,/data-greeting>你好呀！今天想聊些什么？<\/p>/);assert.match(gem,/\['\[data-greeting\]','你好呀！今天想聊些什么？',"Hi! What would you like to talk about\?"\]/);assert.match(gem,/engineMode==='gemini-collab'\?'Gemini':'Gem'/);
 const v=html.match(/data-version="(\d{8}-\d{4})"/)[1];assert(sw.includes('goldy-memory-shell-'+v));assert(html.includes('jm/index.html?v='+v)&&sw.includes('jm/index.html?v='+v));
 for(const f of ['jm-core/jm-hybrid-bridge.js','jm-core/jm-rule-engine.js'])assert(html.includes(f+'?v='+v)&&sw.includes(f+'?v='+v));assert(g.includes('./gem.js?v='+v)&&sw.includes('jm/gem.js?v='+v));
});
