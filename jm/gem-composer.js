(() => {
'use strict';
const root=document.querySelector('.gem-shell');if(!root)return;
const workerURL=new URL('./gem-whisper-worker.js',location.href);if(document.currentScript?.src)workerURL.search=new URL(document.currentScript.src).search;
const q=s=>root.querySelector(s),form=q('.gem-composer'),text=q('textarea'),notice=q('.gem-notice'),mic=q('[data-voice]'),send=q('.gem-send'),cam=q('[data-attach]');
if(!form||!text||!mic||!send||!cam)return;
const t=(zh,en)=>document.documentElement.lang.startsWith('zh')?zh:en;
const say=(zh,en)=>{if(notice)notice.textContent=t(zh,en)};
const el=(tag,props={})=>Object.assign(document.createElement(tag),props);
const btn=(title,handler,css='')=>{const b=el('button',{type:'button',textContent:title,className:css});b.addEventListener('click',handler);return b};
const plus=btn('+',()=>{syncMenu();menu.hidden=!menu.hidden},'gem-btn gem-plus');plus.setAttribute('aria-label','添加 / Add');send.insertAdjacentElement('beforebegin',plus);
cam.setAttribute('aria-label','拍照 / Camera');cam.replaceChildren();cam.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="18" height="15" rx="3"/><path d="m8 6 2-3h4l2 3"/><circle cx="12" cy="13.5" r="3.5"/></svg>');
const picker=(accept,capture)=>{const p=el('input',{type:'file',hidden:true});if(accept)p.accept=accept;if(capture)p.setAttribute('capture',capture);form.append(p);return p};
const camera=picker('image/*','environment'),photo=picker('image/*'),file=picker('');
const menu=el('div',{className:'gem-input-menu',hidden:true}),choices=[btn('',()=>choose(camera)),btn('',()=>choose(photo)),btn('',()=>choose(file))],recover=btn('',()=>{menu.hidden=true;if(legacyRow&&owned(key)){recording=legacyRow;showRecording()}});recover.hidden=true;recover.style.display='none';menu.append(...choices,recover);form.append(menu);
function syncMenu(){[t('拍照','Camera'),t('上传照片','Upload photo'),t('上传文件','Upload file')].forEach((s,i)=>choices[i].textContent=s);recover.textContent=t('恢复旧录音','Recover old recording')}
const selections=new WeakMap();
function choose(p){menu.hidden=true;if(!key){say('请先登录并打开对话。','Sign in and open a conversation first.');return}selections.set(p,{ctx:key,n:epoch});p.click()}
cam.addEventListener('click',()=>choose(camera));
const drafts=el('div',{className:'gem-input-drafts',hidden:true}),saved=el('div',{className:'gem-input-saved',hidden:true});form.insertAdjacentElement('beforebegin',drafts);drafts.insertAdjacentElement('beforebegin',saved);
const recbar=el('div',{className:'gem-recorder',hidden:true}),play=el('audio',{controls:true,preload:'metadata',hidden:true}),convert=btn('',()=>{if(confirm(t('旧录音本地转文字可能下载约41MB模型及运行库。继续？','Transcribing an old recording locally may download a 41 MB model plus runtime. Continue?')))void transcribe()}),discard=btn('',()=>{if(confirm(t('删除这段旧录音？','Delete this old recording?')))void removeRecording()}),hideRecovery=btn('',()=>{endJob();detachRecording();showRecording()}),caption=el('p',{className:'gem-record-caption',textContent:''});caption.setAttribute('role','status');recbar.append(play,convert,discard,hideRecovery,caption);drafts.insertAdjacentElement('beforebegin',recbar);
const MAX_FILES=8,MAX_FILE=20*1024*1024,MAX_TOTAL=60*1024*1024,DB='goldy.memory.gem-input.v1',STORE='items';
let dbPromise,key=null,epoch=0,legacyRow=null,recording=null,recURL=null,worker=null,job=null,jobId=0,urls=[],renderSeq=0;
let nativeSession=null,localReadyLanguage='',probeGeneration=0;
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
function speechLanguage(){return document.documentElement.lang.startsWith('zh')?'zh-CN':'en-AU'}
async function probeLocalSpeech(){
 const seq=++probeGeneration,language=speechLanguage();localReadyLanguage='';
 if(typeof Recognition?.available!=='function')return;
 try{const result=await Recognition.available({langs:[language],processLocally:true});if(seq===probeGeneration&&result==='available'&&language===speechLanguage())localReadyLanguage=language}catch{}
}
function keyboardDictation(){
 // iOS home-screen web apps cannot reliably start system dictation themselves.
 // Opening the existing text field is safe and requires no audio file or model download.
 text.focus();say('请点手机键盘的话筒说话，文字会直接填入；说完点击发送。','Tap the microphone on your keyboard to dictate, then send.');
}
function clearNative(session,abort=false){
 if(!session||nativeSession!==session)return;
 nativeSession=null;mic.setAttribute('aria-pressed','false');mic.setAttribute('aria-label',t('语音输入','Dictate'));
 if(abort)try{session.recognition.abort()}catch{}
}
function startDictation(){
 if(!key){say('请先登录并打开对话。','Sign in and open a conversation first.');return}
 if(nativeSession){try{nativeSession.recognition.stop()}catch{clearNative(nativeSession,true)}return}
 if(recording){endJob();detachRecording();showRecording()}
 if(!Recognition||localReadyLanguage!==speechLanguage()){keyboardDictation();return}
 const ctx=key,rec=new Recognition();
 if(!('processLocally' in rec)){keyboardDictation();return}
 rec.processLocally=true;rec.lang=speechLanguage();rec.continuous=true;rec.interimResults=true;
 const current={ctx,recognition:rec,finals:new Set(),heard:false};nativeSession=current;
 rec.onstart=()=>{if(nativeSession===current&&owned(ctx)){mic.setAttribute('aria-pressed','true');mic.setAttribute('aria-label',t('结束语音输入','Finish dictating'));say('正在听你说话…','Listening…');window.dispatchEvent(new Event('goldy:gem-recording-start'))}};
 rec.onresult=e=>{if(nativeSession!==current||!owned(ctx))return;let preview='';for(let i=e.resultIndex;i<e.results.length;i++){const result=e.results[i],phrase=String(result[0]?.transcript||'').trim();if(result.isFinal&&phrase&&!current.finals.has(i)){current.finals.add(i);current.heard=true;text.value+=(text.value?' ':'')+phrase;text.dispatchEvent(new Event('input',{bubbles:true}))}else if(!result.isFinal)preview+=phrase}if(preview)notice.textContent=preview};
 rec.onerror=()=>{if(nativeSession!==current)return;clearNative(current,true);if(owned(ctx))say('设备语音识别不可用，请点输入框，再点手机键盘的话筒。没有下载模型。','Device speech recognition is unavailable; tap the text field and keyboard microphone. No model downloaded.')};
 rec.onend=()=>{if(nativeSession!==current)return;clearNative(current);if(owned(ctx))say(current.heard?'文字已填入，检查后发送。':'没有识别到文字，请再试或使用键盘话筒。',current.heard?'Text inserted; review and send.':'No speech recognized; retry or use the keyboard microphone.')};
 try{rec.start()}catch{clearNative(current,true);keyboardDictation()}
}
new MutationObserver(()=>void probeLocalSpeech()).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
void probeLocalSpeech();
const id=()=>crypto.randomUUID?.()||Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
function db(){if(!dbPromise)dbPromise=new Promise((res,rej)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{const s=r.result.createObjectStore(STORE,{keyPath:['uid','conversation','id']});s.createIndex('context',['uid','conversation'],{unique:false})};r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error);r.onblocked=()=>rej(Error('Unavailable'))}).catch(e=>{dbPromise=null;throw e});return dbPromise}
const same=(a,b)=>!!a&&!!b&&a[0]===b[0]&&a[1]===b[1],owned=ctx=>!!ctx&&ctx===key;
async function rows(ctx){if(!ctx)return[];const d=await db();return new Promise((res,rej)=>{const tx=d.transaction(STORE,'readonly'),r=tx.objectStore(STORE).index('context').getAll(IDBKeyRange.only(ctx));r.onsuccess=()=>res(r.result);r.onerror=()=>rej(r.error)})}
async function mutate(ctx,fn){const d=await db();return new Promise((res,rej)=>{const tx=d.transaction(STORE,'readwrite'),s=tx.objectStore(STORE),r=s.index('context').getAll(IDBKeyRange.only(ctx));let result;r.onsuccess=()=>{try{result=fn(s,r.result)}catch(e){try{tx.abort()}catch{}rej(e)}};r.onerror=()=>rej(r.error);tx.oncomplete=()=>res(result);tx.onabort=tx.onerror=()=>rej(tx.error||Error('Transaction failed'))})}
async function addFiles(list,ctx,n){if(!owned(ctx)||n!==epoch)return;let count=0;try{await mutate(ctx,(s,items)=>{if(!owned(ctx)||n!==epoch)throw Error('Account changed');let num=items.filter(r=>r.kind==='attachment'&&r.state==='draft').length,total=items.reduce((sum,r)=>sum+(r.blob?.size||0),0);for(const f of list){if(!f.size||f.size>MAX_FILE||num>=MAX_FILES||total+f.size>MAX_TOTAL)continue;s.put({uid:ctx[0],conversation:ctx[1],id:id(),kind:'attachment',state:'draft',name:String(f.name||'attachment').slice(0,240),blob:f,ts:Date.now()});num++;total+=f.size;count++}});if(owned(ctx)){if(count<list.length)say('部分文件超出上限：单个20MB、最多8份待保存、本对话60MB。','Limits: 20 MB per file, 8 drafts, 60 MB per conversation.');await renderCards()}}catch{if(owned(ctx))say('本机存储不可用，附件未保存。','Local storage unavailable; attachment not saved.')}}
for(const p of [camera,photo,file]){p.multiple=p!==camera;p.addEventListener('change',()=>{const selection=selections.get(p),list=Array.from(p.files||[]);selections.delete(p);p.value='';if(selection&&list.length)void addFiles(list,selection.ctx,selection.n)})}
function releaseURLs(){for(const u of urls)URL.revokeObjectURL(u);urls=[]}
function card(row,ctx){const wrap=el('div',{className:'gem-file-card'}),u=URL.createObjectURL(row.blob),a=el('a',{textContent:row.name,href:u,download:row.name,rel:'noopener'});urls.push(u);a.title=t('下载本机文件','Download local file');wrap.append(a,el('small',{textContent:t('仅本机 · 未发给AI','Local only · not sent to AI')+' · '+Math.ceil(row.blob.size/1024)+' KB'}));const x=btn('×',async()=>{try{await mutate(ctx,(s,items)=>{if(owned(ctx)&&items.some(r=>r.id===row.id))s.delete([ctx[0],ctx[1],row.id])});if(owned(ctx))await renderCards()}catch{if(owned(ctx))say('未能删除附件。','Attachment not removed.')}});x.setAttribute('aria-label',t('删除附件','Remove attachment'));wrap.append(x);return wrap}
async function renderCards(){const ctx=key,seq=++renderSeq;releaseURLs();drafts.replaceChildren();saved.replaceChildren();drafts.hidden=saved.hidden=true;if(!ctx)return;try{const list=await rows(ctx);if(!owned(ctx)||seq!==renderSeq)return;const ds=list.filter(r=>r.kind==='attachment'&&r.state==='draft'),ss=list.filter(r=>r.kind==='attachment'&&r.state==='saved');if(ds.length){drafts.hidden=false;drafts.append(...ds.map(r=>card(r,ctx)),btn(t('保存到本机对话','Save locally to chat'),()=>commitDraft(),'gem-local-save'))}if(ss.length){saved.hidden=false;saved.append(...ss.map(r=>card(r,ctx)))}legacyRow=list.find(r=>r.kind==='recording')||null;recover.hidden=!legacyRow;recover.style.display=legacyRow?'':'none';if(recording&&!legacyRow&&!recording.volatile)detachRecording();showRecording()}catch{if(owned(ctx))say('无法读取本机附件。','Cannot read local attachments.')}}
async function commitDraft(){const ctx=key;if(!ctx)return false;try{await mutate(ctx,(s,list)=>{if(!owned(ctx))throw Error('Account changed');for(const r of list)if(r.kind==='attachment'&&r.state==='draft')s.put({...r,state:'saved'})});if(owned(ctx))await renderCards();return true}catch{if(owned(ctx))say('附件仍未确认保存。','Attachment save unconfirmed.');return false}}
function syncSend(){const has=!!text.value.trim();plus.hidden=has;send.hidden=!has;if(has)menu.hidden=true}
text.addEventListener('input',syncSend);new MutationObserver(syncSend).observe(send,{attributes:true,attributeFilter:['disabled']});document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!plus.contains(e.target))menu.hidden=true});
function setContext(uid,conversation){if(!uid||!conversation){reset();return}const next=[String(uid),String(conversation)];if(same(next,key))return;reset();key=next;syncSend();void renderCards()}
function endJob(){jobId++;if(worker){worker.terminate();worker=null}job=null}
function detachRecording(){if(recURL){URL.revokeObjectURL(recURL);recURL=null}try{play.pause()}catch{}play.removeAttribute('src');play.load?.();recording=null}
function reset(){epoch++;renderSeq++;key=null;menu.hidden=true;for(const p of [camera,photo,file]){p.value='';selections.delete(p)}clearNative(nativeSession,true);endJob();releaseURLs();drafts.replaceChildren();saved.replaceChildren();drafts.hidden=saved.hidden=true;detachRecording();legacyRow=null;recover.hidden=true;recover.style.display='none';recbar.hidden=true;mic.setAttribute('aria-pressed','false');syncSend()}
function showRecording(){
 const row=recording;recbar.hidden=!row;
 if(!row)return;
 play.hidden=false;convert.hidden=false;discard.hidden=false;hideRecovery.hidden=false;
 convert.textContent=t('旧录音本地转写（需模型）','Transcribe old recording (model required)');discard.textContent=t('删除旧录音','Delete old recording');hideRecovery.textContent=t('关闭','Close');convert.disabled=!!job;
 if(!recURL){recURL=URL.createObjectURL(row.blob);play.src=recURL}
 if(!job)caption.textContent=t('这是以前保留的录音，仅供恢复；新的语音输入不会生成文件。','This is an earlier saved recording for recovery only. New dictation never creates a recording file.');
}
async function removeRecording(){const row=recording,ctx=key;if(!row||!ctx)return;endJob();try{await mutate(ctx,s=>{if(owned(ctx))s.delete([ctx[0],ctx[1],row.id])});if(owned(ctx)){detachRecording();await renderCards()}}catch{if(owned(ctx))say('旧录音未能删除。','Old recording not removed.')}}
mic.setAttribute('aria-label',t('语音输入','Dictate'));
mic.addEventListener('click',startDictation);
async function decode(blob){const AC=window.AudioContext||window.webkitAudioContext,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!AC||!Offline)throw Error('Audio decode unavailable');const ac=new AC();let audio;try{audio=await ac.decodeAudioData(await blob.arrayBuffer())}finally{await ac.close().catch(()=>{})}const off=new Offline(1,Math.max(1,Math.ceil(audio.duration*16000)),16000),src=off.createBufferSource();src.buffer=audio;src.connect(off.destination);src.start();return new Float32Array((await off.startRendering()).getChannelData(0))}
async function transcribe(){if(job||!recording||!key)return;const ctx=key,n=++jobId,row=recording;job={id:n,ctx};convert.disabled=true;caption.textContent=t('准备本地语音模型…','Preparing local speech model…');try{const samples=await decode(row.blob);if(job?.id!==n||!owned(ctx))return;if(!worker)worker=new Worker(workerURL,{type:'module'});worker.onerror=()=>fail(n,ctx);worker.onmessage=({data})=>{if(data.id!==n||job?.id!==n||!owned(ctx))return;if(data.type==='download')caption.textContent=t('下载本地模型文件：','Downloading model file: ')+data.progress+'%';else if(data.type==='inference')caption.textContent=t('正在设备上转写…','Transcribing on this device…');else if(data.type==='error')fail(n,ctx);else if(data.type==='result'){job=null;convert.disabled=false;if(!data.text){caption.textContent=t('没有识别出文字，原录音仍保留。','No speech recognized; recording retained.');return}text.value+=(text.value?' ':'')+data.text;text.dispatchEvent(new Event('input',{bubbles:true}));caption.textContent=t('转写已填入；编辑后发送，原录音仍保留。','Transcript inserted; edit before sending. Recording retained.');syncSend()}};worker.postMessage({type:'transcribe',id:n,audio:samples},[samples.buffer])}catch{fail(n,ctx)}}
function fail(n,ctx){if(job?.id!==n||!owned(ctx))return;endJob();convert.disabled=false;caption.textContent=t('本地转写未完成；可回放并重试。请检查模型下载或设备支持。','Local transcription incomplete. Replay or retry; check model download and device support.')}
function canLeave(){if(nativeSession){say('请先结束语音输入。','Finish dictation before switching.');return false}return true}
window.GoldyGemInput=Object.freeze({setContext,reset,renderCards,commitDraft,canLeave});window.addEventListener('pagehide',reset);syncMenu();syncSend();
})();
