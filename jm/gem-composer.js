(() => {
'use strict';
const root=document.querySelector('.gem-shell');if(!root)return;
const workerURL=new URL('./gem-whisper-worker.js',location.href);workerURL.search='?v=20261225-2101'; // Local audio-to-text worker; never upload audio.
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
const recbar=el('div',{className:'gem-recorder',hidden:true}),play=el('audio',{controls:true,preload:'metadata',hidden:true}),convert=btn('',()=>void recoverRecording()),discard=btn('',()=>void confirmRemove()),hideRecovery=btn('',()=>{endJob();detachRecording();showRecording()}),caption=el('p',{className:'gem-record-caption',textContent:''});caption.setAttribute('role','status');recbar.append(play,convert,discard,hideRecovery,caption);drafts.insertAdjacentElement('beforebegin',recbar);
const MAX_FILES=8,MAX_FILE=20*1024*1024,MAX_TOTAL=60*1024*1024,DB='goldy.memory.gem-input.v1',STORE='items';
let dbPromise,key=null,epoch=0,legacyRow=null,recording=null,recURL=null,worker=null,jobId=0,urls=[],renderSeq=0;
let recordingSession=null,transcription=null,consentPending=false,consentAbort=null, micAcquire=null;
const status=(zh,en)=>window.GoldyGem?.setVoiceStatus?.(zh?t(zh,en):'');
const tell=(zh,en)=>{if(window.GoldyGem?.notify)window.GoldyGem.notify(t(zh,en));else say(zh,en)};
const busy=()=>!!recordingSession||!!transcription;
const consentGranted=new Set();
const consentKey=uid=>'goldy.memory.jm.record-transcribe-consent.v1:'+encodeURIComponent(uid);
function permitted(ctx){try{return consentGranted.has(ctx[0])||localStorage.getItem(consentKey(ctx[0]))==='1'}catch{return false}}
async function getConsent(ctx){
 if(permitted(ctx))return true;
 if(consentPending)return false;consentPending=true;
 const gate=new AbortController();consentAbort=gate;
 try{const ok=await window.GoldyGem?.ask?.(t('我会先录音，停止后释放麦克风，再在本机转写。首次需下载约41MB模型及运行库；录音不会上传。是否继续？','I’ll record, release the microphone, then transcribe locally. First use downloads a model (~41 MB) and runtime. Audio is not uploaded. Continue?'),[[t('开始录音','Start recording'),true],[t('取消','Cancel'),false]],gate.signal);
 if(ok&&owned(ctx)){consentGranted.add(ctx[0]);try{localStorage.setItem(consentKey(ctx[0]),'1')}catch{}return true}return false
 }finally{consentPending=false;if(consentAbort===gate)consentAbort=null}
}
function syncMic(){
 const phase=recordingSession?.phase||(transcription?'transcribing':'');
 mic.setAttribute('aria-pressed',String(!!recordingSession));mic.setAttribute('aria-label',recordingSession?t('结束录音并转文字','Stop and transcribe'):t('录音转文字','Record audio'));
 if(phase)mic.dataset.dictationState=phase;else delete mic.dataset.dictationState;
 syncSend();
}
function releaseStream(stream){for(const track of stream?.getTracks?.()||[])try{track.stop()}catch{}try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}}
function cancelRecording(){
 const r=recordingSession;recordingSession=null;if(r){clearTimeout(r.timer);try{if(r.rec?.state!=='inactive')r.rec.stop()}catch{}releaseStream(r.stream);r.resolve?.(false)}
 if(transcription){clearTimeout(transcription.timer);transcription.resolve?.(false);transcription=null;endJob()}
 consentAbort?.abort();consentAbort=null;status('','');syncMic()
}
function appendTranscript(phrase){const previous=text.value;const join=previous&&!/\s$/.test(previous)&&(!/[\u3400-\u9fff]$/.test(previous)||!/[\u3400-\u9fff]/.test(phrase[0]))?' ':'';text.value=previous+join+phrase;text.dispatchEvent(new Event('input',{bubbles:true}))}
async function startDictation(){
 if(!key||text.disabled){tell('请先打开可编辑的对话。','Open an editable conversation first.');return}
 if(recordingSession){if(recordingSession.phase==='recording')void finishRecording();return}
 if(transcription||consentPending||micAcquire||root.dataset.state==='thinking'||root.dataset.state==='work')return;
 if(!navigator.mediaDevices?.getUserMedia||!window.MediaRecorder){tell('当前设备不支持应用内录音，可使用手机键盘话筒。','Recording is unavailable. You can use your keyboard microphone.');return}
 const ctx=key,n=epoch;
 const r={ctx,n,phase:'starting',chunks:[],stream:null,rec:null};recordingSession=r;
 r.finished=new Promise(resolve=>r.resolve=resolve);syncMic();
 if(!await getConsent(ctx)||!owned(ctx)||n!==epoch||recordingSession!==r){if(recordingSession===r)cancelRecording();return}
 if(recording){endJob();detachRecording();showRecording()}
 status('等待麦克风权限…','Waiting for microphone permission…');
 window.dispatchEvent(new Event('goldy:gem-recording-start'));
 try{
 const host=window.parent?.GoldyMemoryJMHost;
 const request=host?.requestMicrophone?host.requestMicrophone(window):navigator.mediaDevices.getUserMedia({audio:true});
 micAcquire=request;let stream;try{stream=await request}finally{if(micAcquire===request)micAcquire=null}
 if(recordingSession!==r||!owned(ctx)||n!==epoch){releaseStream(stream);return}r.stream=stream;
 const mime=['audio/mp4','audio/webm;codecs=opus','audio/webm'].find(x=>MediaRecorder.isTypeSupported?.(x));
 const rec=r.rec=mime?new MediaRecorder(stream,{mimeType:mime}):new MediaRecorder(stream);
 rec.ondataavailable=e=>{if(e.data.size)r.chunks.push(e.data)};
 rec.onerror=()=>{if(recordingSession===r){cancelRecording();tell('录音未完成，请重试。','Recording failed. Please try again.')}};
 rec.onstop=()=>{releaseStream(stream);clearTimeout(r.timer);if(recordingSession!==r)return;recordingSession=null;
 const blob=new Blob(r.chunks,{type:rec.mimeType||r.chunks[0]?.type||mime||'audio/mp4'});if(!blob.size||!owned(ctx)||n!==epoch){r.resolve(false);status('','');syncMic();return}
 void transcribeBlob(blob,ctx,n).then(r.resolve);
 };
 rec.start();r.phase='recording';r.timer=setTimeout(()=>void finishRecording(),120000);syncMic();status('正在录音…','Recording…')
 }catch(e){if(recordingSession===r){cancelRecording();tell('无法开启麦克风，请检查系统权限后重试。','Could not open microphone. Check device permission and try again.')}}
}
function finishRecording(){
 const r=recordingSession;if(!r)return transcription?.promise||Promise.resolve(true);
 if(r.phase==='starting'){return Promise.resolve(false)}
 if(r.phase==='recording'){r.phase='stopping';syncMic();status('正在结束录音…','Finishing recording…');
 try{r.rec.stop()}catch{cancelRecording();return Promise.resolve(false)}
 // Stop capture immediately, before decoding or model initialization.
 releaseStream(r.stream);clearTimeout(r.timer);r.timer=setTimeout(()=>{if(recordingSession===r){cancelRecording();tell('录音结束超时，请重试。','Recording could not finish. Try again.')}},5000)
 }
 return r.finished
}
function transcribeBlob(blob,ctx,n){
 const ticket={ctx,n,resolve:null,timer:null};ticket.promise=new Promise(resolve=>ticket.resolve=resolve);transcription=ticket;syncMic();
 const complete=(ok,phrase='')=>{if(transcription!==ticket)return;clearTimeout(ticket.timer);transcription=null;if(!ok)endJob();status('','');if(ok&&owned(ctx)&&n===epoch)appendTranscript(phrase);
 else if(owned(ctx)&&n===epoch){recording={id:id(),blob,volatile:true};showRecording();tell('转写未完成，录音暂时保留，可重试。','Transcription failed. Recording is retained temporarily for retry.')}
 syncMic();ticket.resolve(ok)};
 const watchdog=()=>{clearTimeout(ticket.timer);ticket.timer=setTimeout(()=>complete(false),300000)};watchdog();const j=++jobId;
 status('正在准备转写…','Preparing transcription…');
 (async()=>{try{const samples=await decode(blob);if(transcription!==ticket||!owned(ctx)||n!==epoch)return;
 if(!worker)worker=new Worker(workerURL,{type:'module'});worker.onerror=()=>complete(false);
 worker.onmessage=({data})=>{if(transcription!==ticket||data.id!==j)return;
 if(data.type==='download'){watchdog();status('正在下载模型 '+data.progress+'%','Downloading model '+data.progress+'%')}
 if(data.type==='inference'){watchdog();status('正在转文字…','Transcribing…')}
 if(data.type==='error')complete(false);
 if(data.type==='result')complete(!!String(data.text||'').trim(),String(data.text||'').trim())
 };worker.postMessage({type:'transcribe',id:j,audio:samples},[samples.buffer])
 }catch{complete(false)}})();
 return ticket.promise
}
async function recoverRecording(){const ctx=key,row=recording;if(!ctx||!row||busy()||!await getConsent(ctx)||!owned(ctx))return;detachRecording();showRecording();await transcribeBlob(row.blob,ctx,epoch)}
async function confirmRemove(){if(!recording)return;if(recording.volatile){detachRecording();showRecording();return}const ctx=key,row=recording;const ok=await window.GoldyGem?.ask?.(t('删除这段已保存的旧录音？','Delete this saved recording?'),[[t('删除','Delete'),true],[t('取消','Cancel'),false]]);if(ok&&owned(ctx)&&recording===row)await removeRecording()}
document.addEventListener('visibilitychange',()=>{if(document.hidden&&recordingSession?.phase==='recording')void finishRecording()});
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
function syncSend(){const has=!!text.value.trim()||!!recordingSession||!!transcription;plus.hidden=has;send.hidden=!has;if(has)menu.hidden=true}
text.addEventListener('input',syncSend);new MutationObserver(syncSend).observe(send,{attributes:true,attributeFilter:['disabled']});document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!plus.contains(e.target))menu.hidden=true});
function setContext(uid,conversation){if(!uid||!conversation){reset();return}const next=[String(uid),String(conversation)];if(same(next,key))return;reset();key=next;syncSend();void renderCards()}
function endJob(){jobId++;if(worker){worker.terminate();worker=null}}
function detachRecording(){if(recURL){URL.revokeObjectURL(recURL);recURL=null}try{play.pause()}catch{}play.removeAttribute('src');play.load?.();recording=null}
function reset(){epoch++;renderSeq++;key=null;menu.hidden=true;for(const p of [camera,photo,file]){p.value='';selections.delete(p)}cancelRecording();endJob();releaseURLs();drafts.replaceChildren();saved.replaceChildren();drafts.hidden=saved.hidden=true;detachRecording();legacyRow=null;recover.hidden=true;recover.style.display='none';recbar.hidden=true;mic.setAttribute('aria-pressed','false');syncSend()}
function showRecording(){
 const row=recording;recbar.hidden=!row;
 if(!row)return;
 play.hidden=false;convert.hidden=false;discard.hidden=false;hideRecovery.hidden=false;
 convert.textContent=t('重新转写','Retry transcription');discard.textContent=t('删除旧录音','Delete old recording');hideRecovery.textContent=t('关闭','Close');convert.disabled=busy();
 if(!recURL){recURL=URL.createObjectURL(row.blob);play.src=recURL}
 caption.textContent='';
}
async function removeRecording(){const row=recording,ctx=key;if(!row||!ctx)return;endJob();try{await mutate(ctx,s=>{if(owned(ctx))s.delete([ctx[0],ctx[1],row.id])});if(owned(ctx)){detachRecording();await renderCards()}}catch{if(owned(ctx))say('旧录音未能删除。','Old recording not removed.')}}
mic.setAttribute('aria-label',t('语音输入','Dictate'));
mic.addEventListener('click',startDictation);
async function decode(blob){const AC=window.AudioContext||window.webkitAudioContext,Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!AC||!Offline)throw Error('Audio decode unavailable');const ac=new AC();let audio;try{audio=await ac.decodeAudioData(await blob.arrayBuffer())}finally{await ac.close().catch(()=>{})}const off=new Offline(1,Math.max(1,Math.ceil(audio.duration*16000)),16000),src=off.createBufferSource();src.buffer=audio;src.connect(off.destination);src.start();return new Float32Array((await off.startRendering()).getChannelData(0))}
function canLeave(){if(busy()){tell('录音或转写还在进行；完成后可切换页面。','Recording or transcription is still active; switch after it completes.');return false}return true}
function canFinish(){return !!recordingSession||!!transcription}
function finishForSubmit(){return finishRecording()}
window.GoldyGemInput=Object.freeze({setContext,reset,renderCards,commitDraft,canLeave,isBusy:busy,canFinish,finishForSubmit});window.addEventListener('pagehide',reset);syncMenu();syncSend();
})();
