(() => {
'use strict';
const root=document.querySelector('.gem-shell');if(!root)return;
const workerURL=new URL('./gem-whisper-worker.js',location.href);workerURL.search='?v=20261225-2101'; // Existing explicit old-recording recovery asset only.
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
function syncMenu(){[t('拍照','Camera'),t('上传照片','Upload photo'),t('上传文件','Upload file')].forEach((s,i)=>choices[i].textContent=s);recover.textContent=t('恢复旧录音','Recover old recording');revokeSpeech.textContent=t('撤销系统语音许可','Remove system speech consent');revokeSpeech.hidden=!systemConsent();revokeSpeech.style.display=revokeSpeech.hidden?'none':''}
const selections=new WeakMap();
function choose(p){menu.hidden=true;if(!key){say('请先登录并打开对话。','Sign in and open a conversation first.');return}selections.set(p,{ctx:key,n:epoch});p.click()}
cam.addEventListener('click',()=>choose(camera));
const drafts=el('div',{className:'gem-input-drafts',hidden:true}),saved=el('div',{className:'gem-input-saved',hidden:true});form.insertAdjacentElement('beforebegin',drafts);drafts.insertAdjacentElement('beforebegin',saved);
const recbar=el('div',{className:'gem-recorder',hidden:true}),play=el('audio',{controls:true,preload:'metadata',hidden:true}),convert=btn('',()=>{if(confirm(t('旧录音本地转文字可能下载约41MB模型及运行库。继续？','Transcribing an old recording locally may download a 41 MB model plus runtime. Continue?')))void transcribe()}),discard=btn('',()=>{if(confirm(t('删除这段旧录音？','Delete this old recording?')))void removeRecording()}),hideRecovery=btn('',()=>{endJob();detachRecording();showRecording()}),caption=el('p',{className:'gem-record-caption',textContent:''});caption.setAttribute('role','status');recbar.append(play,convert,discard,hideRecovery,caption);drafts.insertAdjacentElement('beforebegin',recbar);
const MAX_FILES=8,MAX_FILE=20*1024*1024,MAX_TOTAL=60*1024*1024,DB='goldy.memory.gem-input.v1',STORE='items';
let dbPromise,key=null,epoch=0,legacyRow=null,recording=null,recURL=null,worker=null,job=null,jobId=0,urls=[],renderSeq=0;
let nativeSession=null,localReadyLanguage='',probeGeneration=0,consentContext=null;
const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
const START_MS=8000,QUIET_MS=12000,STOP_MS=2500,MAX_MS=120000,consents=new Set();
const consentKey=uid=>'goldy.memory.jm.system-dictation-consent.v1:'+encodeURIComponent(uid);
function systemConsent(ctx=key){if(!ctx)return false;try{return localStorage.getItem(consentKey(ctx[0]))==='1'||consents.has(ctx[0])}catch{return consents.has(ctx[0])}}
function grantSystemConsent(ctx){if(!owned(ctx))return false;consents.add(ctx[0]);try{localStorage.setItem(consentKey(ctx[0]),'1')}catch{}return true}
function revokeSystemConsent(){if(!key)return;consents.delete(key[0]);try{localStorage.removeItem(consentKey(key[0]))}catch{}if(nativeSession?.kind==='system')clearNative(nativeSession,true);hideSpeechConsent();syncMenu();say('已取消系统语音授权。下次可重新选择。','System speech consent removed. You can choose again next time.')}
const speechConsent=el('section',{className:'gem-dictation-consent',hidden:true}),speechExplain=el('p'),speechAllow=btn('',()=>{const ctx=consentContext;if(!owned(ctx)||text.disabled){hideSpeechConsent();return}if(grantSystemConsent(ctx)){hideSpeechConsent();beginNative('system',ctx)}}),speechKeyboard=btn('',()=>{hideSpeechConsent();keyboardDictation()}),speechCancel=btn('',()=>{hideSpeechConsent();say('已取消语音授权。','Speech consent cancelled.')});
speechConsent.setAttribute('role','group');speechConsent.append(speechExplain,speechAllow,speechKeyboard,speechCancel);form.insertAdjacentElement('beforebegin',speechConsent);
const revokeSpeech=btn('',revokeSystemConsent);revokeSpeech.hidden=true;menu.append(revokeSpeech);
function showSpeechConsent(ctx){consentContext=ctx;speechExplain.textContent=t('系统语音识别可能联网，由手机或浏览器的语音服务处理。Goldy 不保存录音、不下载模型，也不会自动发送文字。','System speech may use a network service operated by your device or browser. Goldy does not store recordings, download a model, or send the text automatically.');speechAllow.textContent=t('允许系统识别','Allow system speech');speechKeyboard.textContent=t('键盘话筒','Keyboard microphone');speechCancel.textContent=t('取消','Cancel');speechConsent.setAttribute('aria-label',t('系统语音识别授权','System speech consent'));speechConsent.hidden=false;speechAllow.focus({preventScroll:true})}
function hideSpeechConsent(){consentContext=null;speechConsent.hidden=true}
function speechLanguage(){return document.documentElement.lang.startsWith('zh')?'zh-CN':'en-AU'}
async function probeLocalSpeech(){
 const seq=++probeGeneration,language=speechLanguage();localReadyLanguage='';
 if(typeof Recognition?.available!=='function')return;
 try{const result=await Recognition.available({langs:[language],processLocally:true});if(seq===probeGeneration&&result==='available'&&language===speechLanguage())localReadyLanguage=language}catch{}
}
function keyboardDictation(){
 // An iOS Home Screen web app may not expose native Web Speech. The OS keyboard
 // microphone can be activated only by the user, never by this page.
 if(!key||text.disabled){say('请先登录并打开可编辑的对话。','Sign in and open an editable conversation first.');return}
 window.dispatchEvent(new Event('goldy:gem-recording-start'));
 try{text.focus({preventScroll:true})}catch{text.focus()}
 say('请点输入框，再点手机键盘的话筒说话。文字填入后检查并发送。','Tap the text field and your keyboard microphone. Review the inserted text, then send.');
}
function active(session){return !!session&&nativeSession===session&&owned(session.ctx)&&session.n===epoch&&!text.disabled}
function cancelTimers(session){for(const k of ['startTimer','quietTimer','stopTimer','maxTimer']){clearTimeout(session[k]);session[k]=null}}
function clearNative(session,abort=false){
 if(!session||nativeSession!==session)return;
 nativeSession=null;cancelTimers(session);
 mic.setAttribute('aria-pressed','false');mic.setAttribute('aria-label',t('语音输入','Dictate'));delete mic.dataset.dictationState;
 // Clear handlers before abort so aborted callbacks cannot mutate the old draft.
 const rec=session.recognition;for(const k of ['onstart','onresult','onerror','onend','onspeechstart'])try{rec[k]=null}catch{}
 if(abort)try{rec.abort()}catch{}
}
function finishNative(session,reason='end',abort=false){
 if(nativeSession!==session)return;const keep=owned(session.ctx)&&session.n===epoch,heard=session.heard;
 clearNative(session,abort);if(!keep)return;
 if(reason==='start-timeout'){if(session.kind==='local')localReadyLanguage='';say('语音识别启动超时。请重试或点输入框使用键盘话筒。','Speech could not start in time. Retry or use the keyboard microphone.');return}
 if(reason==='cancel'){say('已停止语音输入；已有文字保留。','Dictation stopped; existing text retained.');return}
 if(heard){say('文字已填入，检查后发送。','Text inserted; review and send.');return}
 say('没有识别到文字，请再试或使用键盘话筒。','No speech recognized; retry or use the keyboard microphone.');
}
function stopNative(session,reason='end'){
 if(nativeSession!==session)return;
 if(session.phase==='starting'){finishNative(session,'cancel',true);return}
 if(session.phase==='stopping'){finishNative(session,reason,true);return}
 session.phase='stopping';mic.dataset.dictationState='stopping';clearTimeout(session.quietTimer);clearTimeout(session.maxTimer);
 say('正在结束语音输入…','Finishing dictation…');
 session.stopTimer=setTimeout(()=>finishNative(session,reason,true),STOP_MS);
 try{session.recognition.stop()}catch{finishNative(session,reason,true)}
}
function quiet(session){clearTimeout(session.quietTimer);if(active(session)&&session.phase==='listening')session.quietTimer=setTimeout(()=>stopNative(session,'quiet'),QUIET_MS)}
function recognitionError(session,code){
 if(nativeSession!==session)return;const keep=owned(session.ctx)&&session.n===epoch;
 clearNative(session,true);if(!keep)return;
 if(session.kind==='local'&&!['not-allowed','service-not-allowed','aborted','no-speech'].includes(code))localReadyLanguage='';
 if(code==='not-allowed'||code==='service-not-allowed')say('麦克风或语音识别权限未允许；请检查系统设置，或使用键盘话筒。','Microphone or speech permission denied. Check system settings or use the keyboard microphone.');
 else if(code==='audio-capture')say('无法使用麦克风，请检查设备或使用键盘话筒。','Microphone unavailable. Check your device or use the keyboard microphone.');
 else if(code==='no-speech')say('没有识别到文字，已有文字保留；可重试或使用键盘话筒。','No speech recognized; existing text retained. Retry or use the keyboard microphone.');
 else if(code==='aborted')say('语音输入已结束，已有文字保留。','Dictation ended; existing text retained.');
 else say('语音识别暂不可用，请重试或使用键盘话筒。已有文字保留。','Speech recognition is unavailable. Retry or use the keyboard microphone. Existing text retained.');
}
function appendPhrase(phrase,language){
 const previous=text.value;const join=previous&&!/\s$/.test(previous)&&(!language.startsWith('zh')||!/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]$/.test(previous)||!/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]/.test(phrase[0]))?' ':'';
 text.value=previous+join+phrase;text.dispatchEvent(new Event('input',{bubbles:true}));
}
function beginNative(kind,ctx){
 if(!owned(ctx)||text.disabled||nativeSession)return;
 let rec;
 try{rec=new Recognition();if(kind==='local'){if(!('processLocally' in rec)||localReadyLanguage!==speechLanguage()){localReadyLanguage='';startDictation();return}rec.processLocally=true;if(rec.processLocally!==true){localReadyLanguage='';startDictation();return}}else{if(!systemConsent(ctx))return;if('processLocally' in rec)rec.processLocally=false}
  rec.lang=speechLanguage();rec.continuous=true;rec.interimResults=true;
 }catch{if(kind==='local')localReadyLanguage='';keyboardDictation();return}
 const current={ctx,n:epoch,kind,language:speechLanguage(),recognition:rec,finals:new Set(),heard:false,phase:'starting'};
 nativeSession=current;mic.setAttribute('aria-pressed','true');mic.setAttribute('aria-label',t('停止语音输入','Stop dictating'));mic.dataset.dictationState='starting';
 say('正在启动语音识别… 再点话筒停止。','Starting speech recognition… Tap the microphone again to stop.');
 // Stop the existing private TTS before the device microphone starts.
 window.dispatchEvent(new Event('goldy:gem-recording-start'));
 current.startTimer=setTimeout(()=>finishNative(current,'start-timeout',true),START_MS);
 const listening=()=>{if(!active(current)||current.phase!=='starting')return;clearTimeout(current.startTimer);current.phase='listening';mic.dataset.dictationState='listening';say('正在听你说话… 再点停止。','Listening… Tap again to stop.');quiet(current);current.maxTimer=setTimeout(()=>stopNative(current,'limit'),MAX_MS)};
 rec.onstart=listening;
 rec.onspeechstart=()=>quiet(current);
 rec.onresult=e=>{
  if(!active(current))return;if(current.phase==='starting')listening();if(!['listening','stopping'].includes(current.phase))return;
  quiet(current);let preview='';
  for(let i=e.resultIndex;i<e.results.length;i++){
   const result=e.results[i],phrase=String(result[0]?.transcript||'').trim();
   if(result.isFinal&&phrase&&!current.finals.has(i)){current.finals.add(i);current.heard=true;appendPhrase(phrase,current.language)}else if(!result.isFinal)preview+=phrase;
  }
  if(preview&&notice)notice.textContent=preview;
 };
 rec.onerror=e=>recognitionError(current,e.error);
 rec.onend=()=>finishNative(current,'end');
 try{rec.start()}catch{if(kind==='local')localReadyLanguage='';clearNative(current,true);keyboardDictation()}
}
function startDictation(){
 if(!key||text.disabled){say('请先登录并打开可编辑的对话。','Sign in and open an editable conversation first.');return}
 if(nativeSession){stopNative(nativeSession);return}
 if(recording){endJob();detachRecording();showRecording()}
 if(!Recognition){hideSpeechConsent();keyboardDictation();return}
 if(localReadyLanguage===speechLanguage()){hideSpeechConsent();beginNative('local',key);return}
 if(systemConsent()){hideSpeechConsent();beginNative('system',key);return}
 if(!speechConsent.hidden){hideSpeechConsent();return}
 showSpeechConsent(key);
}
let lastSpeechLanguage=speechLanguage();
new MutationObserver(()=>{const language=speechLanguage();if(language===lastSpeechLanguage)return;lastSpeechLanguage=language;if(nativeSession&&nativeSession.language!==language)finishNative(nativeSession,'cancel',true);hideSpeechConsent();void probeLocalSpeech()}).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(nativeSession)finishNative(nativeSession,'cancel',true);hideSpeechConsent()}});
window.addEventListener('storage',e=>{if(key&&e.key===consentKey(key[0])&&e.newValue!=='1'){consents.delete(key[0]);if(nativeSession?.kind==='system')finishNative(nativeSession,'cancel',true);hideSpeechConsent();syncMenu()}});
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
function reset(){epoch++;renderSeq++;key=null;menu.hidden=true;for(const p of [camera,photo,file]){p.value='';selections.delete(p)}clearNative(nativeSession,true);hideSpeechConsent();endJob();releaseURLs();drafts.replaceChildren();saved.replaceChildren();drafts.hidden=saved.hidden=true;detachRecording();legacyRow=null;recover.hidden=true;recover.style.display='none';recbar.hidden=true;mic.setAttribute('aria-pressed','false');syncSend()}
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
function canSubmit(){if(nativeSession){say('请先结束语音输入，检查文字后发送。','Finish dictating and review the text before sending.');return false}hideSpeechConsent();return true}
window.GoldyGemInput=Object.freeze({setContext,reset,renderCards,commitDraft,canLeave,canSubmit});window.addEventListener('pagehide',reset);syncMenu();syncSend();
})();
