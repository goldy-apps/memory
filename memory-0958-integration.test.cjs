'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(__dirname+'/index.html','utf8');
const gem=fs.readFileSync(__dirname+'/jm/gem.js','utf8');
const gemHtml=fs.readFileSync(__dirname+'/jm/index.html','utf8');
const sw=fs.readFileSync(__dirname+'/launch-sw.js','utf8');
const {createJMCore}=require('./jm-core/jm-brain.js');
const {createHybridBridge}=require('./jm-core/jm-hybrid-bridge.js');
function harness(){
 const saved=new Map(),calls=[],ctxA={owner:'uid:A',ready:true,version:1,signal:new AbortController().signal},ctxB={owner:'uid:B',ready:true,version:2,signal:new AbortController().signal};
 const c={session:ctxA,localStorage:{getItem:k=>saved.get(k)||null,setItem:(k,v)=>saved.set(k,v)},window:{GoldyMemoryViewportFocus:()=>{}},assertSession(ctx){if(ctx!==c.session||ctx.signal.aborted)throw Error('session changed')},getComputedStyle(){return{getPropertyValue:()=>''}},openUnifiedSettings:(g,s)=>calls.push(['settings',g,s]),go:p=>calls.push(['go',p]),selectPage:p=>calls.push(['page',p]),AbortController};
 vm.createContext(c);
 const a=html.indexOf('let jmFrame=null,jmBusy=false'),b=html.indexOf('function openJM()',a),d=html.indexOf('window.GoldyMemoryJMHost=Object.freeze',b),e=html.indexOf('async function jmSend',d);
 assert(a>=0&&b>a&&d>b&&e>d);
 vm.runInContext(html.slice(a,b)+html.slice(d,e)+`;globalThis.fixture={getJMMode,setJMMode,closeJM,attach(frame,ctx){jmFrame=frame;jmSession=ctx},setBusy(v){jmBusy=v}}`,c);
 const win={GoldyGemInput:{canLeave:()=>true},GoldyGem:{setEngineMode:m=>calls.push(['mode',m]),unbindProvider:()=>calls.push(['unbind'])}},frame={contentWindow:win,remove:()=>calls.push(['remove'])};
 return {c,ctxA,ctxB,saved,calls,win,frame,api:c.fixture,host:c.window.GoldyMemoryJMHost};
}
test('actual host preserves explicit mode, isolates A→B→A, rejects stale frame and busy mode switching',()=>{
 const h=harness();h.api.attach(h.frame,h.ctxA);assert.equal(h.host.getMode(h.win),'autonomous');assert(h.host.setMode(h.win,'gemini-collab'));assert.equal(h.host.getMode(h.win),'gemini-collab');h.api.closeJM();assert.equal(h.api.getJMMode(),'gemini-collab');
 h.c.session=h.ctxB;h.api.attach(h.frame,h.ctxB);assert.equal(h.host.getMode(h.win),'autonomous');assert.equal(h.host.setMode({},'gemini-collab'),false);h.api.setBusy(true);assert.equal(h.host.setMode(h.win,'gemini-collab'),false);h.api.setBusy(false);assert(h.host.setMode(h.win,'autonomous'));
 h.c.session=h.ctxA;assert.equal(h.host.getMode(h.win),null);h.api.attach(h.frame,h.ctxA);assert.equal(h.host.getMode(h.win),'gemini-collab');
});
test('actual host closes iframe before Direct My Settings; in-progress recording blocks switch',()=>{
 const h=harness();h.api.attach(h.frame,h.ctxA);h.win.GoldyGemInput.canLeave=()=>false;assert.equal(h.host.openSettings(h.win,'settings'),false);assert.deepEqual(h.calls,[]);
 h.win.GoldyGemInput.canLeave=()=>true;assert(h.host.openSettings(h.win,'settings'));assert.deepEqual(h.calls,[['unbind'],['remove'],['settings','settings',undefined]]);assert.match(html,/frame\.allow='microphone; camera'/);
});
test('real local rules serve greeting without Gemini adapter; unavailable model not falsely claimed',async()=>{
 let external=0;const core=createJMCore({owner:'fixture-A',modelConfig:{runtime:'none'},memoryActions:{execute:async()=>{throw Error('unexpected write')}}});
 const bridge=createHybridBridge({jmCore:core,getGeminiAdapter:()=>{external++;throw Error('forbidden in local mode')}});
 const reply=await bridge.send('你好',{mode:'autonomous'});assert.equal(reply.hybridMode,'autonomous');assert.match(reply.text,/你好/);assert.equal(external,0);
 const unknown=await bridge.send('请详细解释分子动力学算法',{mode:'autonomous'});assert.equal(unknown.isLLM,false);assert.equal(external,0);assert.doesNotMatch(unknown.text,/no_local_model_configured/);
});
test('explicit Gemini mode without binding returns honest failure, does not fall back to local engine',async()=>{
 let local=0;const core={actions:{},handleMessage:async()=>{local++;return{text:'should not call'}},learning:{getOwner:()=> 'fixture-A'}};
 const bridge=createHybridBridge({jmCore:core,initialMode:'gemini-collab',getGeminiAdapter:()=>null});const res=await bridge.send('你好',{mode:'gemini-collab'});assert.equal(res.ok,false);assert.equal(res.hybridMode,'gemini-collab');assert.equal(bridge.getMode(),'gemini-collab');assert.equal(local,0);
});
test('Gem actual editor is not a preview, mode switching never implicit, storage precedes send',()=>{
 assert.match(gemHtml,/data-preview="false"/);assert.match(gem,/if\(!preview&&!recordMsg\(text,'user'\)\)/);
 const start=gem.indexOf('async function submit()'),end=gem.indexOf("input.addEventListener('focus'",start);const src=gem.slice(start,end);
 assert(src.indexOf("recordMsg(text,'user')")<src.indexOf('provider.send('));assert.doesNotMatch(src,/requestEngine\(|applyEngine\(/);assert.match(src,/uid:identity.uid,sessionVersion:identity.version/);
 assert.doesNotMatch(gem,/SpeechRecognition|webkitSpeechRecognition/);assert.match(html,/syncJMTheme/);assert.match(html,/GoldyGem\.setLanguage/);
});
test('every new entrypoint asset matches versioned static cache; no authenticated network cache',()=>{
 const v=html.match(/data-version="(\d{8}-\d{4})"/)[1];assert.match(sw,new RegExp('goldy-memory-shell-'+v));assert.match(gemHtml,/gem-composer.js\?v=\d{8}-\d{4}/);const gemVersion=gemHtml.match(/data-version="(\d{8}-\d{4})"/)[1];assert(html.includes('jm/index.html?v='+gemVersion));
 for(const name of ['gem.js','gem.css']){const v=gemHtml.match(new RegExp(name.replace('.','\\.')+'\\?v=(\\d{8}-\\d{4})'))?.[1];assert(v&&sw.includes('jm/'+name+'?v='+v)&&fs.existsSync(path.join(__dirname,'jm',name)),name)}for(const name of ['gem-composer.js','gem-composer.css','memory-ui.js']){const v=gemHtml.match(new RegExp(name.replace('.','\\.')+'\\?v=(\\d{8}-\\d{4})'))?.[1];assert(v&&sw.includes('jm/'+name+'?v='+v)&&fs.existsSync(path.join(__dirname,'jm',name)),name)}const composerV=gemHtml.match(/gem-composer\.js\?v=(\d{8}-\d{4})/)[1];assert(sw.includes('jm/gem-whisper-worker.js?v='+composerV)&&fs.existsSync(path.join(__dirname,'jm/gem-whisper-worker.js')));
 for(const name of ['jm/assets/flying-angel.png','jm/assets/winged-egg-hd.webp'])assert(sw.includes(name)&&fs.statSync(path.join(__dirname,name)).size>0);
 assert.match(sw,/req\.method!=='GET'\|\|req\.headers\.has\('Authorization'\)/);assert.match(sw,/if\(!nav&&!allowed\.has\(u\.href\)\)return/);
});
