(() => {
'use strict';
const root=document.querySelector('.gem-shell');if(!root)return;
const preview=root.dataset.preview==='true';
const q=s=>root.querySelector(s), chat=q('.gem-chat'), input=q('textarea'), send=q('.gem-send'), panel=q('.gem-panel'), notice=q('.gem-notice');
const topBar=q('.gem-top');const measureGemHeader=()=>{if(topBar)root.style.setProperty('--gem-header-bottom',Math.ceil(topBar.getBoundingClientRect().bottom-root.getBoundingClientRect().top)+'px')};if(topBar&&typeof ResizeObserver==='function'){const headerObserver=new ResizeObserver(measureGemHeader);try{headerObserver.observe(topBar,{box:'border-box'})}catch{headerObserver.observe(topBar)}}if(typeof MutationObserver==='function')new MutationObserver(measureGemHeader).observe(document.documentElement,{attributes:true,attributeFilter:['style']});window.addEventListener('resize',measureGemHeader);measureGemHeader();
const isZh=()=>(document.documentElement.lang||'').startsWith('zh');
const t=(a,b)=>isZh()?a:b;
const stateNames={chat:t('陪伴','Chat'),thinking:t('思考','Thinking'),work:t('工作','Working'),reminder:t('提醒','Reminder'),sleep:t('待机','Resting')};
// Current-account thread store; retain legacy history and drafts without destructive migration.
const newId=()=>crypto.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
const storageFor=uid=>{try{return uid?window.localStorage:window.sessionStorage}catch{return null}};
const legacyDraftKey=uid=>uid?'goldy.memory.jm.draft.v1:'+uid:'goldy.memory.jm.draft.preview';
const historyKey=uid=>'goldy.memory.jm.threads.v2:'+uid;
const threadDraftKey=(uid,id)=>'goldy.memory.jm.thread-draft.v2:'+uid+':'+id;
const voiceKey=uid=>'goldy.memory.jm.auto-read.v1:'+uid;
let conversationId=null,threads=[],engineMode='autonomous',autoSpeak=false,storeInvalid=false;
function readStored(uid,key,fallback){try{return storageFor(uid)?.getItem(key)??fallback}catch{return fallback}}
function writeStored(uid,key,value){try{const st=storageFor(uid);if(!st)throw Error('storage unavailable');if(value===null)st.removeItem(key);else st.setItem(key,value);return true}catch{if(notice)notice.textContent=t('本机存储暂不可用，当前内容仍在页面中。','Local storage unavailable; current content remains on screen.');return false}}
// Immutable per-event journal prevents same-account tabs from overwriting one another's chats.
const journalPrefix=uid=>'goldy.memory.jm.journal.v3:'+encodeURIComponent(uid)+':';
function journalWrite(uid,event){const id=event.eventId||newId();return writeStored(uid,journalPrefix(uid)+id,JSON.stringify({...event,eventId:id}))}
function mergeJournal(uid,rows){
 const st=storageFor(uid),prefix=journalPrefix(uid),map=new Map(rows.map(r=>[r.id,{...r,messages:[...r.messages]}])),events=[];
 try{for(let i=0;i<(st?.length||0);i++){const k=st.key(i);if(!k?.startsWith(prefix))continue;try{const ev=JSON.parse(st.getItem(k)||'null');if(ev&&typeof ev.threadId==='string'&&['create','message','delete'].includes(ev.kind))events.push(ev)}catch{}}}catch{}
 events.sort((a,b)=>(a.ts||0)-(b.ts||0)||String(a.eventId).localeCompare(String(b.eventId)));
 for(const e of events){let row=map.get(e.threadId);if(!row){row={id:e.threadId,title:e.title||t('新对话','New chat'),messages:[],created:e.created||e.ts,updated:e.ts};map.set(row.id,row)}
  if(e.kind==='delete'){row.deleted=Math.max(row.deleted||0,e.ts||0);continue}
  if(e.kind==='message'&&e.message?.journalId&&typeof e.message.text==='string'&&!row.messages.some(m=>m.journalId===e.message.journalId)){row.messages.push(e.message);row.updated=Math.max(row.updated||0,e.ts||0)}
 }
 for(const row of map.values()){row.messages.sort((a,b)=>(a.ts||0)-(b.ts||0)||String(a.journalId||'').localeCompare(String(b.journalId||'')));const first=row.messages.find(m=>m.kind==='user');if(first)row.title=first.text.slice(0,54)}
 return [...map.values()];
}
function loadThreads(uid){
 const raw=readStored(uid,historyKey(uid),null);
 if(raw!==null){try{const x=JSON.parse(raw);if(!Array.isArray(x.threads)||x.threads.some(r=>!r||typeof r.id!=='string'||!Array.isArray(r.messages)))throw Error('bad threads');return {...x,threads:mergeJournal(uid,x.threads)}}catch{return {threads:mergeJournal(uid,[]),active:null,invalid:true}}}
 let legacy=[];if(uid)try{legacy=JSON.parse(readStored(uid,'goldy.memory.jm.history.v1:'+uid,'[]'))}catch{}
 const items=Array.isArray(legacy)?legacy.filter(m=>m&&typeof m.text==='string'&&['user','assistant'].includes(m.kind)):[],draft=readStored(uid,legacyDraftKey(uid),'');
 const id=items.length||draft?'legacy-v1':newId();if(draft&&!readStored(uid,threadDraftKey(uid,id),''))writeStored(uid,threadDraftKey(uid,id),draft);
 const rows=mergeJournal(uid,items.length||draft?[{id,title:items.find(m=>m.kind==='user')?.text.slice(0,54)||t('新对话','New chat'),messages:items,created:Date.now(),updated:Date.now()}]:[]);
 if(!rows.length){const now=Date.now(),row={id,title:t('新对话','New chat'),messages:[],created:now,updated:now};if(uid)journalWrite(uid,{kind:'create',threadId:id,title:row.title,created:now,ts:now});rows.push(row)}
 return {threads:rows,active:rows.find(r=>!r.deleted)?.id||id}
}
function persistThreads(){
 if(!session?.uid||storeInvalid)return false;
 // Do not duplicate journal-backed payloads into the aggregate cache or erase existing source history.
 const uid=session.uid;threads=mergeJournal(uid,threads);const metadata=threads.map(row=>({...row,messages:row.messages.filter(m=>!m.journalId)}));
 return writeStored(uid,historyKey(uid),JSON.stringify({threads:metadata,active:conversationId}));
}
// Each open composer has its own draft lane; clearing one tab never removes a different tab's draft.
const draftLane=newId();
const draftLanePrefix=(uid,id)=>threadDraftKey(uid,id)+':lane:';
function saveDraft(uid,val){
 if(!conversationId||uid!==session?.uid)return false;const key=draftLanePrefix(uid,conversationId)+draftLane;
 if(!val&&readStored(uid,key,null)===null&&!loadDraft(uid))return true;
 return writeStored(uid,key,JSON.stringify({text:val||'',ts:Date.now()}))
}
function loadDraft(uid){
 if(!conversationId)return '';const prefix=draftLanePrefix(uid,conversationId),st=storageFor(uid);
 const own=readStored(uid,prefix+draftLane,null);if(own!==null)try{return JSON.parse(own).text||''}catch{}
 let latest=null;try{for(let i=0;i<(st?.length||0);i++){const k=st.key(i);if(!k?.startsWith(prefix))continue;try{const v=JSON.parse(st.getItem(k)||'null');if(v&&typeof v.text==='string'&&(!latest||v.ts>=latest.ts))latest=v}catch{}}}catch{}
 return latest?latest.text:readStored(uid,threadDraftKey(uid,conversationId),'')
}
function activeThread(){return threads.find(x=>x.id===conversationId&&!x.deleted)}
function recordMsg(text,kind){
 if(!session?.uid||kind==='note')return kind==='note';if(storeInvalid)return false;
 threads=mergeJournal(session.uid,threads);const row=activeThread();if(!row)return false;
 const ts=Date.now(),journalId=newId(),message={text,kind:kind==='user'?'user':'assistant',ts,journalId};
 if(!journalWrite(session.uid,{eventId:journalId,kind:'message',threadId:row.id,title:row.title,created:row.created,ts,message}))return false;
 row.messages.push(message);if(row.messages.length===1&&kind==='user')row.title=text.slice(0,54);row.updated=ts;
 // The immutable per-message entry is durable even if the optional aggregate cache cannot be written.
 persistThreads();renderThreads();return true
}

let current='chat', renderer=null, provider=null, generation=0, controller=null, session=null, idleTimer=null, wakeTimer=null, eggTimer=null, autoSleepTimer=null, seqTimer1=null, seqTimer2=null, taskAction='hold_egg';

const IDLE_SLEEP_MS=45000;
const verifiedCaps=new Set();
const safeClear=id=>{try{if(typeof clearTimeout==='function'&&id!=null)clearTimeout(id)}catch{}};
const safeDelay=(fn,ms)=>{try{if(typeof setTimeout==='function'){const id=setTimeout(fn,ms);id?.unref?.();return id}}catch{}return null};
const animations=['flap','float','spin','fold'];let lastMotion=0,flightTimer=null,flightRequest=null,idleMotionTimer=null;
function pulseEgg(motion=animations[lastMotion++%animations.length]){
 const egg=q('.gem-egg');if(!egg||root.dataset.flight==='true'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 delete egg.dataset.motion;void egg.offsetWidth;egg.dataset.motion=motion;safeClear(eggTimer);eggTimer=safeDelay(()=>delete egg.dataset.motion,3700)
}
function triggerWakeToEgg(){pulseEgg('float')}
function resetIdleSleep(){safeClear(idleTimer);safeClear(idleMotionTimer);if(current==='chat'&&!controller){idleTimer=safeDelay(()=>{if(current==='chat'&&!controller)state('sleep')},IDLE_SLEEP_MS);idleMotionTimer=safeDelay(()=>{if(current==='chat'&&!controller)pulseEgg()},18000)}}
function syncFlight(name){const active=['thinking','work','reminder'].includes(name)&&!!controller;if(active&&flightRequest!==generation){flightRequest=generation;root.dataset.flight='true';safeClear(flightTimer);flightTimer=safeDelay(()=>delete root.dataset.flight,4600)}if(!active){safeClear(flightTimer);delete root.dataset.flight;flightRequest=null}}
function engineLabel(){return engineMode==='gemini-collab'?'Gemini':'Gem'}
function syncEngine(){
 const placeholder=engineMode==='gemini-collab'?t('给 Gemini 发消息…','Message Gemini…'):t('给 Gem 发消息…','Message Gem…');input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);
 const label=q('[data-engine-status]');if(label)label.textContent=current==='thinking'?t('正在思考…','Thinking…'):['work','reminder'].includes(current)?t('正在工作…','Working…'):engineLabel();
 q('.gem-identity')?.setAttribute('aria-label',engineLabel()+' · '+stateNames[current]);const select=q('#jm-engine');if(select){select.value=engineMode;select.disabled=!!controller}
 root.querySelectorAll('[data-engine-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.engineMode===engineMode));b.disabled=!!controller})
}
function applyEngine(mode){if(!['autonomous','gemini-collab'].includes(mode))return false;engineMode=mode;syncEngine();return true}
function requestEngine(mode){if(controller||!session||!window.parent.GoldyMemoryJMHost?.setMode(window,mode)){syncEngine();return false}return applyEngine(mode)}
function state(name){
  if(name!=='chat')delete root.dataset.finished;
  if(!Object.hasOwn(stateNames,name))throw new Error('Invalid state');
  const prev=current;current=name;root.dataset.state=name; q('[data-auto-status]')?.replaceChildren(stateNames[name]); syncFlight(name);
  syncEngine();
  root.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===name)));
  safeClear(seqTimer1);safeClear(seqTimer2);
  if((name==='work'||name==='reminder')&&taskAction==='hold_egg'){
    root.dataset.eggPhase='rise';
    if(prev==='sleep')triggerWakeToEgg();
    seqTimer1=safeDelay(()=>{if(current===name&&taskAction==='hold_egg')root.dataset.eggPhase='cup'},520);
    seqTimer2=safeDelay(()=>{if(current===name&&taskAction==='hold_egg')root.dataset.eggPhase='hold'},1020);
  }else{
    root.dataset.eggPhase='idle';
    if(prev==='sleep'&&(name==='work'||name==='reminder'||name==='thinking'))pulseEgg();
  }
  if(name==='chat'){resetIdleSleep()}else{safeClear(idleTimer);safeClear(idleMotionTimer)}
  if(renderer){
    const active=renderer;
    const fallback=()=>{if(renderer!==active)return;renderer=null;try{active.dispose()}catch{}q('.gem-avatar').hidden=false};
    try{Promise.resolve(active.setState(name,{opacity:name==='chat'||name==='thinking'?.2:name==='sleep'?.2:1})).catch(fallback)}catch{fallback()}
  }
}

// ---- Reuse main website's unified GoldyAudio component (constructor -> instance.start(items, options), zero duplicate TTS cache) ----
let activeSpeakBtn=null,voicePlayer=null;
// The parent supplies only the active verified Memory account; no tokens persist in this iframe.
window.GoldyAccount=Object.freeze({state:()=>window.parent.GoldyMemoryJMHost?.voiceAccount(window)||null});
function stopSpeech(){
  try{voicePlayer?.stop();window.GoldyPrivateVoice?.reset?.()}catch{}
  if(activeSpeakBtn){activeSpeakBtn.classList.remove('is-active');activeSpeakBtn=null}
}
function makeActBar(text,publicText=false){
  const bar=document.createElement('div');bar.className='gem-msg-actions';
  const mk=(label,svg,fn)=>{const b=document.createElement('button');b.type='button';b.className='gem-act-btn';b.innerHTML=svg+'<span>'+label+'</span>';b.addEventListener('click',()=>fn(b));return b};
  const sIcon='<svg viewBox="0 0 24 24"><path d="M11 5 6 9H3v6h3l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/></svg>';
  const cIcon='<svg viewBox="0 0 24 24"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
  const shIcon='<svg viewBox="0 0 24 24"><path d="M12 15V3m-4 4 4-4 4 4M8 10H5v11h14V10h-3"/></svg>' ;
  const speakButton=mk(t('朗读','Speak'),sIcon,(b)=>{
    if(preview){if(notice)notice.textContent=t('统一语音尚未接通','Unified voice is not connected');return;}
    if(activeSpeakBtn===b){stopSpeech();return}
    stopSpeech();
    const done=()=>{if(activeSpeakBtn===b){b.classList.remove('is-active');activeSpeakBtn=null}};
    activeSpeakBtn=b;b.classList.add('is-active');
    if(!window.GoldyAudio||!window.WMMicrosoftVoice){done();notice.textContent=t('统一语音暂不可用，请稍后重试。','Unified voice is unavailable. Try again.');return}
    if(!publicText){
      const user=window.GoldyAccount.state();if(!user?.uid||!user.emailVerified||!window.GoldyPrivateVoice?.getAudio){done();notice.textContent=t('请登录已验证的 Goldy Account 后朗读私人内容。','Sign in to a verified Goldy Account for private narration.');return}
      if(!window.GoldyPrivateVoice.hasConsent(user.uid)){
        window.GoldyPrivateVoice.allowConsent(user.uid);
      }
    }
    if(!voicePlayer)voicePlayer=new window.GoldyAudio({privateProvider:window.GoldyPrivateVoice?.getAudio});
    voicePlayer.onState=value=>{if(value==='ready')done()};
    voicePlayer.onError=err=>{done();if(err?.name!=='AbortError')notice.textContent=t('统一语音暂不可用，请稍后重试。','Unified voice is temporarily unavailable. Try again.')};
    const locale=/[\u4e00-\u9fff]/.test(text)?'zh-CN':'en-GB';
    const items=[];for(let i=0;i<text.length;i+=1000)items.push({text:text.slice(i,i+1000),locale});
    voicePlayer.unlock();Promise.resolve(voicePlayer.start(items,{privacy:publicText?'public':'private',title:'Gem · Goldy AI'})).catch(voicePlayer.onError);
  });speakButton.dataset.speak='';bar.appendChild(speakButton);
  if(!publicText){const user=window.GoldyAccount.state();if(!user?.uid||!window.GoldyPrivateVoice?.hasConsent?.(user.uid)){const d=document.createElement('small');d.className='gem-voice-disclosure';d.textContent=t('私人朗读经现有微软语音服务处理、按账号加密缓存；点朗读即启用。','Private narration uses existing Microsoft voice and account-encrypted cache; tap Speak to enable.');bar.appendChild(d)}}
  bar.appendChild(mk(t('复制','Copy'),cIcon,async(b)=>{
    try{await navigator.clipboard.writeText(text);const sp=b.querySelector('span');if(sp){const old=sp.textContent;sp.textContent=t('已复制','Copied');setTimeout(()=>{sp.textContent=old},1200)}}catch{}
  }));
  bar.appendChild(mk(t('分享','Share'),shIcon,async()=>{
    try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);if(notice)notice.textContent=t('已复制分享内容','Copied to share')}}catch{}
  }));
  return bar;
}

function cleanReply(text){return String(text).replace(/no_local_model_configured/g,t('尚未配置本机语言模型','No local language model configured')).replace(/^\[(?:自主规则引擎|协作模式|双引擎协作|本机保存状态)[^\]\n]*\]\s*/,'').replace(/^你好呀！我是 JM（自主规则引擎运行中）。.*$/,'你好呀！我是 Gem。今天有什么需要我帮你记住的吗？')}
function append(text,kind='',skipPersist=false){if(kind!=='user'&&kind!=='note')text=cleanReply(text);
  const p=document.createElement('p');p.className='gem-msg '+kind;p.textContent=text;
  if(kind!=='user'&&kind!=='note'&&typeof document.createElement==='function'&&chat.appendChild){
    const w=document.createElement('div');w.className='gem-msg-wrap';
    w.appendChild(p);w.appendChild(makeActBar(text));
    chat.appendChild(w);
  }else{
    chat.appendChild(p);
  }
  chat.scrollTop=chat.scrollHeight;
  if(!skipPersist)recordMsg(text,kind);
  return p.parentNode?.querySelector?.('[data-speak]')||null;
}
function resize(){input.style.height='42px';input.style.height=Math.min(128,Math.max(42,input.scrollHeight))+'px'} // The memory composer keeps a stable height; long input scrolls.
function update(){input.disabled=!preview&&!session;send.disabled=!input.value.trim()||(!preview&&!verifiedCaps.has('text'))||!!controller||storeInvalid;syncEngine()}
function abort(){generation++;delete root.dataset.finished;safeClear(idleTimer);safeClear(wakeTimer);safeClear(eggTimer);safeClear(autoSleepTimer);safeClear(seqTimer1);safeClear(seqTimer2);safeClear(idleMotionTimer);safeClear(flightTimer);delete root.dataset.flight;if(controller)controller.abort();controller=null;update()}
function syncOnboardCard(){const ready=verifiedCaps.has('text');root.dataset.bound=String(ready);const oc=q('[data-onboard-card]');if(oc)oc.hidden=preview||!session||readStored(session.uid,'goldy.memory.jm.onboard.v1:'+session.uid,'')==='1'||!!activeThread()?.messages?.length}
function clear(){abort();stopSpeech();chat.querySelectorAll('.gem-msg,.gem-msg-wrap').forEach(x=>{if(!x.querySelector?.('[data-greeting]'))x.remove()});syncOnboardCard();state('chat');chat.scrollTop=0;notice.textContent=''}
function ensureThread(){let row=activeThread();if(row)return row;row={id:newId(),title:t('新对话','New chat'),messages:[],created:Date.now(),updated:Date.now()};threads.push(row);conversationId=row.id;if(session?.uid&&!storeInvalid)journalWrite(session.uid,{kind:'create',threadId:row.id,title:row.title,created:row.created,ts:row.created});return row}
function switchThread(id,{create=false}={}){
 if(!session||controller||(create&&storeInvalid)||window.GoldyGemInput?.canLeave?.()===false)return false;
 if(!create&&!threads.some(x=>x.id===id&&!x.deleted))return false;
 if(conversationId)saveDraft(session.uid,input.value);window.GoldyGemInput?.reset?.();
 if(create){conversationId=null;ensureThread()}else{conversationId=id}
 clear();const row=activeThread();(row?.messages||[]).forEach(m=>{if(typeof m.text==='string')append(m.text,m.kind==='user'?'user':'',true)});
 input.value=loadDraft(session.uid);resize();chat.scrollTop=0;persistThreads();window.GoldyGemInput?.setContext?.(session.uid,conversationId);window.GoldyGemInput?.renderCards?.();syncOnboardCard();renderThreads();update();return true
}
function deleteThread(id){if(!session||controller||storeInvalid||window.GoldyGemInput?.canLeave?.()===false)return;const row=threads.find(x=>x.id===id&&!x.deleted);if(!row)return;row.deleted=Date.now();if(!journalWrite(session.uid,{kind:'delete',threadId:id,ts:row.deleted})){delete row.deleted;renderThreads();return}persistThreads();if(id===conversationId){const next=threads.find(x=>!x.deleted);switchThread(next?.id,{create:!next})}else{persistThreads();renderThreads()}}
function renderThreads(){
 const rows=threads.filter(x=>!x.deleted&&x.id&&Array.isArray(x.messages)).sort((a,b)=>(b.updated||0)-(a.updated||0)),term=(q('[data-history-search]')?.value||'').trim().toLowerCase();
 function list(host,items){if(!host)return;host.replaceChildren();for(const row of items){const w=document.createElement('div');w.className='gem-history-item';const open=document.createElement('button');open.type='button';open.textContent=row.title||t('新对话','New chat');open.title=open.textContent;open.setAttribute('aria-current',String(row.id===conversationId));open.addEventListener('click',()=>{if(switchThread(row.id))showDrawer(false)});const del=document.createElement('button');del.type='button';del.textContent='×';del.setAttribute('aria-label',t('删除对话 ','Delete chat ')+open.textContent);del.addEventListener('click',()=>deleteThread(row.id));w.append(open,del);host.append(w)}}
 list(q('[data-history-list]'),rows.filter(row=>!term||(row.title||'').toLowerCase().includes(term)||row.messages.some(m=>typeof m?.text==='string'&&m.text.toLowerCase().includes(term))));list(q('[data-recent]'),rows);
}
async function submit(){
  const text=input.value.trim();if(!text||send.disabled||window.GoldyGemInput?.canSubmit?.()===false)return;const submittedThread=conversationId;
  if(!preview&&(!provider||!session||!verifiedCaps.has('text')))return;
  if(!preview&&!recordMsg(text,'user')){saveDraft(session.uid,input.value);notice.textContent=t('本机对话尚未保存，草稿保留，请先恢复存储后再发送。','Chat not yet saved locally. Draft retained; restore storage before sending.');return}
  append(text,'user',!preview);input.value='';saveDraft(session?.uid||null,'');resize();
  if(preview){
    append(t('本地预览：消息未发送至 Gemini。','Local preview: message was not sent to Gemini.'),'note');
    state('chat');update();return;
  }
  const token=++generation,identity=session,aborter=new AbortController();controller=aborter;state('thinking');update();
  try{
    const result=await provider.send({text,uid:identity.uid,sessionVersion:identity.version,signal:aborter.signal,onState:name=>{if(token===generation&&identity===session&&!aborter.signal.aborted&&['thinking','work','reminder','chat'].includes(name))state(name)}});
    if(token!==generation||identity!==session||aborter.signal.aborted)return;
    if(typeof result?.text!=='string'||!result.text.trim())throw Error('Invalid reply');
    const speak=append(cleanReply(result.text));
    if(result.ok!==false&&submittedThread===conversationId){try{await window.GoldyGemInput?.commitDraft?.()}catch{notice.textContent=t('附件仍保留在本机草稿中。','Attachments remain in the local draft.')}if(token!==generation||identity!==session||aborter.signal.aborted)return;window.GoldyGemInput?.renderCards?.();if(autoSpeak&&speak)speak.click()}
    if(result.actionResult?.committed){root.dataset.finished='true';q('[data-auto-status]')?.replaceChildren(t('已完成','Completed'))}
  }catch(err){
    if(token===generation&&!aborter.signal.aborted)append(t('消息未得到确认，请检查连接。','No confirmed response. Check connection.'),'note');
  }finally{
    if(token===generation){controller=null;if(root.dataset.finished==='true'){current='chat';root.dataset.state='chat';root.dataset.finished='true';update();safeDelay(()=>{if(token===generation&&root.dataset.finished==='true'){delete root.dataset.finished;state('chat')}},1000)}else{state('chat');update()}}
  }
}

input.addEventListener('focus',()=>window.parent.GoldyMemoryJMHost?.composerFocus(window,true));input.addEventListener('blur',()=>window.parent.GoldyMemoryJMHost?.composerFocus(window,false));
input.addEventListener('input',()=>{if(current==='sleep')state('chat');else resetIdleSleep();saveDraft(session?.uid||null,input.value);resize();update()});
q('form').addEventListener('submit',e=>{e.preventDefault();submit()});
input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit()}});
q('[data-new]').addEventListener('click',()=>{if(switchThread(null,{create:true}))panel.hidden=true});
q('[data-settings]')?.addEventListener('click',()=>{panel.hidden=true;window.parent.GoldyMemoryJMHost?.openSettings(window,'settings')});
function setTaskAction(a){
  if(a!=='hover'&&a!=='hold_egg')return;
  taskAction=a;root.dataset.taskAction=a;
  try{window.localStorage?.setItem('goldy.gem.task-action.v1',a)}catch{}
  root.querySelectorAll('[data-task-action]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.taskAction===a)));
}
setTaskAction(taskAction);
q('.gem-identity')?.addEventListener('click',()=>{if(current==='sleep')state('chat');panel.hidden=!panel.hidden;if(!panel.hidden){showDrawer(false);pulseEgg()}});
q('#jm-engine')?.addEventListener('change',e=>requestEngine(e.target.value));
root.querySelectorAll('[data-engine-mode]').forEach(b=>b.addEventListener('click',()=>{if(requestEngine(b.dataset.engineMode))showDrawer(false)}));
root.querySelectorAll('[data-egg-action]').forEach(b=>b.addEventListener('click',()=>pulseEgg(b.dataset.eggAction)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.hidden=true;showDrawer(false)}});
document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!e.target.closest('[data-settings],.gem-identity'))panel.hidden=true});
window.addEventListener('storage',e=>{if(!session?.uid||storeInvalid||!e.key?.startsWith(journalPrefix(session.uid)))return;threads=mergeJournal(session.uid,threads);renderThreads()});
window.addEventListener('pagehide',()=>{abort();stopSpeech();voicePlayer?.destroy();window.GoldyGemInput?.reset?.()});
window.addEventListener('goldy:gem-recording-start',stopSpeech);

window.GoldyGem=Object.freeze({
  version:2,
  setState:state,
  attachRenderer(candidate){
    if(!candidate||typeof candidate.setState!=='function'||typeof candidate.dispose!=='function')throw Error('Invalid renderer');
    const previous=renderer;renderer=null;try{previous?.dispose()}catch{}
    renderer=candidate;q('.gem-avatar').hidden=true;state(current);
    return ()=>{if(renderer===candidate){renderer=null;try{candidate.dispose()}catch{}q('.gem-avatar').hidden=false}};
  },
  getState:()=>current,
  setLanguage:applyLanguage,
  setEngineMode:mode=>applyEngine(mode),
  getEngineMode:()=>engineMode,
  setTaskAction,
  getTaskAction:()=>taskAction,
  // Host website mounts verified account identity & unified Gemini authorization adapter. No keys stored in Gem.
  bindProvider(adapter,identity,capabilities){
    if(preview)throw Error('Preview has no network provider');
    if(!identity?.uid||!Number.isSafeInteger(identity.version)||typeof adapter?.send!=='function'||!Array.isArray(capabilities))throw Error('Invalid provider');
    window.GoldyGemInput?.reset?.();clear();
    session=Object.freeze({uid:identity.uid,version:identity.version});
    provider=adapter;
    verifiedCaps.clear();
    if(capabilities.includes('text'))verifiedCaps.add('text');
    const saved=loadThreads(session.uid);threads=saved.threads;conversationId=saved.active;storeInvalid=!!saved.invalid;ensureThread();persistThreads();
    applyEngine(window.parent.GoldyMemoryJMHost?.getMode?.(window)||'autonomous');autoSpeak=readStored(session.uid,voiceKey(session.uid),'0')==='1'&&!!window.GoldyPrivateVoice?.hasConsent?.(window.GoldyAccount.state()?.uid);syncAutoSpeak();
    input.value=loadDraft(session.uid);resize();activeThread()?.messages.forEach(m=>{if(m&&typeof m.text==='string')append(m.text,m.kind==='user'?'user':'',true)});chat.scrollTop=0;window.GoldyGemInput?.setContext?.(session.uid,conversationId);window.GoldyGemInput?.renderCards?.();renderThreads();
    notice.textContent=storeInvalid?t('历史数据格式待核对，未覆盖原件。','Saved history needs verification; originals not overwritten.'):verifiedCaps.has('text')?'':t('记忆接口尚未就绪','Memory interface not ready');
    syncOnboardCard();syncAuthStatus();update();
  },
  unbindProvider(){
    window.GoldyGemInput?.reset?.();window.GoldyGemInput?.setContext?.(null,null);stopSpeech();autoSpeak=false;syncAutoSpeak();
    if(histPanel)showDrawer(false);
    if(histList)histList.textContent='';
    clear();input.value='';resize();
    provider=null;session=null;threads=[];conversationId=null;storeInvalid=false;renderThreads();verifiedCaps.clear();
    syncOnboardCard();syncAuthStatus();update();
  }
});

// ---- 9:20 UI Controls (history drawer, bilingual toggle, host auth status dialog) ----
const histPanel=q('.gem-history-panel'), histList=q('[data-history-list]');
function showDrawer(show){if(!histPanel)return;histPanel.hidden=!show;q('[data-drawer-backdrop]').hidden=!show;q('[data-history]')?.setAttribute('aria-expanded',String(show));if(show){panel.hidden=true;renderThreads()}}
q('[data-history]')?.addEventListener('click',()=>showDrawer(histPanel.hidden));
q('[data-history-close]')?.addEventListener('click',()=>showDrawer(false));
q('[data-drawer-backdrop]')?.addEventListener('click',()=>showDrawer(false));
q('[data-drawer-new]')?.addEventListener('click',()=>{if(switchThread(null,{create:true}))showDrawer(false)});
q('[data-drawer-search]')?.addEventListener('click',()=>{const field=q('[data-history-search]');field.hidden=!field.hidden;if(!field.hidden)field.focus();else{field.value='';renderThreads()}});
q('[data-history-search]')?.addEventListener('input',renderThreads);
q('[data-drawer-settings]')?.addEventListener('click',()=>{showDrawer(false);window.parent.GoldyMemoryJMHost?.openSettings(window,'settings')});
function syncAutoSpeak(){q('[data-auto-speak]')?.setAttribute('aria-pressed',String(autoSpeak))}
function enableAutoSpeak(){const u=window.GoldyAccount.state();if(!session||!u?.uid||!u.emailVerified||!window.GoldyPrivateVoice?.allowConsent){notice.textContent=t('请先登录已验证的 Goldy Account。','Sign in to a verified Goldy Account first.');return}window.GoldyPrivateVoice.allowConsent(u.uid);autoSpeak=true;writeStored(session.uid,voiceKey(session.uid),'1');syncAutoSpeak();if(!voicePlayer&&window.GoldyAudio)voicePlayer=new window.GoldyAudio({privateProvider:window.GoldyPrivateVoice?.getAudio});voicePlayer?.unlock()}
q('[data-auto-speak]')?.addEventListener('click',()=>{if(autoSpeak){autoSpeak=false;writeStored(session?.uid,voiceKey(session?.uid),'0');stopSpeech();syncAutoSpeak();return}const u=window.GoldyAccount.state();if(u?.uid&&window.GoldyPrivateVoice?.hasConsent?.(u.uid)){enableAutoSpeak();return}const box=q('.gem-auto-consent');if(box){box.hidden=!box.hidden;return}const el=document.createElement('div');el.className='gem-auto-consent';const text=document.createElement('span');text.textContent=t('自动朗读新回复：由现有微软语音服务处理，按账号加密缓存。可随时关闭。','Auto-read new replies via existing Microsoft voice with account-encrypted caching. Turn off anytime.');const enable=document.createElement('button');enable.type='button';enable.textContent=t('启用','Enable');enable.addEventListener('click',()=>{enableAutoSpeak();el.hidden=true});el.append(text,enable);notice.after(el)});
function applyLanguage(value){
 const en=value==='en'||String(value).startsWith('en-');document.documentElement.lang=en?'en':'zh-CN';
 Object.assign(stateNames,{chat:t('陪伴','Chat'),thinking:t('思考','Thinking'),work:t('工作','Working'),reminder:t('提醒','Reminder'),sleep:t('待机','Resting')});
 const labels=[['[data-greeting]','你好呀！今天想聊些什么？',"Hi! What would you like to talk about?"],['[data-onboard-text]','如果需要更自由的写作与对话，可使用你已有的 Gemini 密钥。无需绑定也可以先使用 Gem 本地记忆功能。','Use your existing Gemini key for flexible writing and chat, or start with local Gem memory without linking.'],['[data-onboard-next]','下一步','Next'],['[data-onboard-skip]','暂不绑定','Not now'],['[data-onboard-auth]','打开密钥设置','Open key settings'],['[data-drawer-new]','新建','New'],['[data-history-search]','搜索对话','Search chats']];
 for(const [sel,zh,english] of labels){const el=q(sel);if(!el)continue;if(el.tagName==='INPUT')el.placeholder=t(zh,english);else el.textContent=t(zh,english)}
 for(const [page,zh,english] of [['notes','记事','Notes'],['important','记忆','Memory'],['jm','Gem','Gem'],['home','我的','Me']]){const el=q('.gem-bottom-nav [data-memory-nav="'+page+'"] span');if(el)el.textContent=t(zh,english)}
 syncEngine();renderThreads();syncOnboardCard();
}
q('[data-lang]')?.addEventListener('click',()=>applyLanguage(isZh()?'en':'zh'));

const authModal=q('[data-auth-modal]'), authStatus=q('[data-auth-status]');
function syncAuthStatus(){if(authStatus)authStatus.textContent=t('自主引擎就绪状态以本机回复为准；Gemini 协作需官网统一授权。','Autonomous engine status is shown in replies; Gemini collaboration needs site authorization.');syncOnboardCard()}
function openUnifiedAuth(){if(panel)panel.hidden=true;if(authModal)authModal.hidden=true;if(!window.parent.GoldyMemoryJMHost?.openSettings(window,'gemini')&&notice)notice.textContent=t('密钥设置暂未加载，请刷新本页。','Key settings unavailable. Refresh this page.')}
q('[data-onboard-next]')?.addEventListener('click',()=>{q('[data-onboard-step]').hidden=false;q('[data-onboard-next]').hidden=true});
q('[data-onboard-skip]')?.addEventListener('click',()=>{if(session)writeStored(session.uid,'goldy.memory.jm.onboard.v1:'+session.uid,'1');syncOnboardCard()});
q('[data-onboard-auth]')?.addEventListener('click',()=>{if(session)writeStored(session.uid,'goldy.memory.jm.onboard.v1:'+session.uid,'1');openUnifiedAuth()});
q('[data-auth-open]')?.addEventListener('click',openUnifiedAuth);
q('[data-auth-close]')?.addEventListener('click',()=>{if(authModal)authModal.hidden=true});
q('[data-auth-launch]')?.addEventListener('click',openUnifiedAuth);

q('[data-copy-prompt]')?.addEventListener('click',async()=>{
  const prompt='请用简单步骤告诉我如何在 Google AI Studio 免费申请一个 Gemini API Key（不要让我把真实密钥发回聊天窗口）。';
  try{await navigator.clipboard.writeText(prompt);if(notice)notice.textContent=t('已复制提问提示词','Prompt copied')}catch{}
});

authModal?.addEventListener('click',(e)=>{if(e.target===authModal)authModal.hidden=true});

// Attach Speak/Copy/Share bar to initial greeting bubble too
const greetEl=q('[data-greeting]');
if(greetEl&&greetEl.parentNode===chat){
  const gw=document.createElement('div');gw.className='gem-msg-wrap';
  chat.insertBefore(gw,greetEl);gw.appendChild(greetEl);gw.appendChild(makeActBar(greetEl.textContent,true));
}

notice.textContent='';
syncOnboardCard();syncAuthStatus();update();state('chat');
})();
