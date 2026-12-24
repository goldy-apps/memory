const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/jm/gem-composer.js','utf8'),worker=fs.readFileSync(__dirname+'/jm/gem-whisper-worker.js','utf8');
class Node {
 constructor(tag){this.tagName=tag;this.children=[];this.listeners={};this.attrs={};this.value='';this.hidden=false}
 addEventListener(n,f){(this.listeners[n]||=[]).push(f)}
 setAttribute(n,v){this.attrs[n]=v}
 removeAttribute(n){delete this.attrs[n]}
 append(...nodes){this.children.push(...nodes)}
 replaceChildren(...nodes){this.children=nodes}
 insertAdjacentElement(where,n){this.adj??=[];this.adj.push(n)}
 insertAdjacentHTML(where,s){this.html=s}
 contains(n){return n===this||this.children.includes(n)}
 click(){for(const f of this.listeners.click||[])f({target:this})}
 emit(n){for(const f of this.listeners[n]||[])f({target:this})}
 dispatchEvent(e){this.emit(e.type)}
 pause(){}load(){}
}
function fakeDB(){
 const store=new Map();let db;
 const transaction=(name,mode)=>{
  const tx={error:null,done:false,abort(){this.error=Error('abort');this.done=true;this.onabort?.()}};
  function after(){setImmediate(()=>{if(!tx.done){tx.done=true;tx.oncomplete?.()}})}
  const api={put(row){store.set(JSON.stringify([row.uid,row.conversation,row.id]),row)},delete(key){store.delete(JSON.stringify(key))},index(){return{getAll(ctx){const r={};setImmediate(()=>{r.result=[...store.values()].filter(x=>x.uid===ctx[0]&&x.conversation===ctx[1]);r.onsuccess?.();after()});return r}}}};
  tx.objectStore=()=>api;return tx
 };
 db={transaction,createObjectStore(){return{createIndex(){}}}};
 return {store,open(){const r={result:db};setImmediate(()=>{r.onsuccess?.()});return r}}
}
function harness(db=fakeDB()){
 const selectors={};for(const n of ['.gem-composer','textarea','.gem-notice','[data-voice]','.gem-send','[data-attach]'])selectors[n]=new Node(n);
 const root={querySelector:s=>selectors[s]},events={},tracks=[],recorderInstances=[],revoked=[];
 const document={querySelector:()=>root,documentElement:{lang:'zh-CN'},createElement:tag=>new Node(tag),addEventListener(){}};
 const window={MediaRecorder:true,addEventListener(n,f){events[n]=f},dispatchEvent(){},AudioContext:null};
 class Recorder{constructor(stream,opts){this.stream=stream;this.mimeType='audio/webm';this.state='inactive';recorderInstances.push(this)}static isTypeSupported(){return true}start(){this.state='recording'}pause(){this.state='paused'}resume(){this.state='recording'}stop(){this.state='inactive';this.ondataavailable?.({data:new Blob(['audio'],{type:'audio/webm'})});setImmediate(()=>this.onstop?.())}}
 const context={document,window,MutationObserver:class{observe(){}},crypto:require('crypto').webcrypto,location:{href:'https://example.test/jm/index.html'},URL:class extends URL{static createObjectURL(){return 'blob:test-'+Math.random()}static revokeObjectURL(v){revoked.push(v)}},Blob,MediaRecorder:Recorder,navigator:{mediaDevices:{getUserMedia:async()=>{const track={stopped:false,stop(){this.stopped=true},addEventListener(){}};tracks.push(track);return{getTracks:()=>[track]}}}},indexedDB:db,IDBKeyRange:{only:x=>x},Event,performance,requestAnimationFrame:()=>1,cancelAnimationFrame(){},setImmediate,console};
 vm.createContext(context);vm.runInContext(source,context);
 const controller=window.GoldyGemInput,form=selectors['.gem-composer'],cam=selectors['[data-attach]'],mic=selectors['[data-voice]'],fileInputs=form.children.filter(n=>n.tagName==='input');
 return {controller,selectors,form,cam,mic,fileInputs,db,tracks,recorderInstances,revoked}
}
const settle=async()=>{for(let i=0;i<12;i++)await new Promise(r=>setImmediate(r))};
test('actual module registers scoped composer, plus/send toggle and provider-local attachment label',()=>{
 const h=harness(),plus=h.selectors['.gem-send'].adj[0];assert.equal(plus.hidden,false);assert.equal(h.selectors['.gem-send'].hidden,true);h.selectors.textarea.value='example';h.selectors.textarea.emit('input');assert.equal(plus.hidden,true);assert.equal(h.selectors['.gem-send'].hidden,false);assert.match(source,/未发给AI/)
});
test('camera selection is associated with the context at picker opening, not change callback',async()=>{
 const h=harness();h.controller.setContext('A','1');await settle();h.cam.click();h.controller.setContext('B','1');h.fileInputs[0].files=[new Blob(['private'])];h.fileInputs[0].emit('change');await settle();assert.equal(h.db.store.size,0);
 h.cam.click();h.fileInputs[0].files=[new Blob(['allowed'])];h.fileInputs[0].emit('change');await settle();assert.equal(h.db.store.size,1);assert.equal([...h.db.store.values()][0].uid,'B');assert.equal([...h.db.store.values()][0].state,'draft');assert.equal(await h.controller.commitDraft(),true);await settle();assert.equal([...h.db.store.values()][0].state,'saved');h.controller.setContext('A','1');await settle();assert.equal(h.db.store.size,1);assert.ok(h.revoked.length>0);
 const reopened=harness(h.db);reopened.controller.setContext('A','1');await settle();const draftHost=reopened.form.adj.find(n=>n.className==='gem-input-drafts'),savedHost=draftHost.adj.find(n=>n.className==='gem-input-saved');assert.equal(savedHost.hidden,true);reopened.controller.setContext('B','1');await settle();assert.equal(savedHost.hidden,false);assert.equal(savedHost.children.length,1);reopened.controller.setContext('B','2');await settle();assert.equal(savedHost.hidden,true);
});
test('actual recording UI uses simulated MediaRecorder; stop persists same-account blob, tracks close on switch',async()=>{
 const h=harness();h.controller.setContext('A','1');await settle();h.mic.click();await settle();assert.equal(h.recorderInstances.length,1);assert.equal(h.recorderInstances[0].state,'recording');
 const recbar=h.form.adj[0].adj[1]||h.form.adj[0].adj.find(x=>x.className==='gem-recorder');assert.ok(recbar);const buttons=recbar.children.filter(x=>x.tagName==='button');buttons[0].click();assert.equal(h.recorderInstances[0].state,'paused');buttons[0].click();assert.equal(h.recorderInstances[0].state,'recording');h.mic.click();await settle();assert.equal(h.tracks[0].stopped,true);assert.equal([...h.db.store.values()][0].uid,'A');
 h.controller.setContext('B','2');await settle();h.mic.click();await settle();h.controller.setContext('A','1');await settle();assert.equal(h.tracks[1].stopped,true);assert.equal([...h.db.store.values()].some(x=>x.uid==='B'&&x.kind==='recording'),true)
});
test('worker has fixed free model/version and no network audio upload; actual model inference requires device test',()=>{
 assert.match(worker,/Xenova\/whisper-tiny/);assert.match(worker,/5332fcc35e32a33b86612b9a57a89be7906102b1/);assert.match(worker,/transformers@2\.17\.2/);assert.match(worker,/task:'transcribe'/);assert.doesNotMatch(source+worker,/SpeechRecognition|fetch\(|XMLHttpRequest/);assert.match(source,/job\?\.id!==n\|\|!owned\(ctx\)/)
});
