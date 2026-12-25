(() => {
'use strict';
const root=document.querySelector('.gem-shell');if(!root)return;
const preview=root.dataset.preview==='true';
const q=s=>root.querySelector(s), chat=q('.gem-chat'), input=q('textarea'), send=q('.gem-send'), panel=q('.gem-panel'), notice=q('.gem-notice');
const topBar=q('.gem-top'),footerBar=q('.gem-footer');
function nearChatEnd(){return chat.scrollHeight-chat.clientHeight-chat.scrollTop<=32}
let measuredTop=-1,measuredFooter=-1,previousChatHeight=0;
function measureGemOverlay(){
 if(!topBar||!footerBar||root.dataset.gemInlineSettings||!chat.clientHeight)return;
 const priorScroll=chat.scrollTop, height=chat.clientHeight, bounds=root.getBoundingClientRect();
 const pin=nearChatEnd()||(previousChatHeight>0&&height!==previousChatHeight&&chat.scrollHeight-previousChatHeight-priorScroll<=32);
 const heightChanged=height!==previousChatHeight;previousChatHeight=height;
 const top=Math.max(0,Math.ceil(topBar.getBoundingClientRect().bottom-bounds.top));
 const bottom=Math.max(0,Math.ceil(bounds.bottom-footerBar.getBoundingClientRect().top));
 if(top===measuredTop&&bottom===measuredFooter){if(heightChanged&&pin)chat.scrollTop=chat.scrollHeight;return}
 const topDelta=measuredTop<0?0:top-measuredTop;
 measuredTop=top;measuredFooter=bottom;
 root.style.setProperty('--gem-header-bottom',top+'px');root.style.setProperty('--gem-footer-height',bottom+'px');
 // Expanded input, attachments, keyboard or work status must not hide the final reply
 // or send a reader back to the end while they are reading an earlier message.
 if(pin)chat.scrollTop=chat.scrollHeight;else if(priorScroll>0)chat.scrollTop=Math.max(0,priorScroll+topDelta)
}
if(typeof ResizeObserver==='function'){const overlayObserver=new ResizeObserver(measureGemOverlay);for(const el of [topBar,footerBar,root])if(el)try{overlayObserver.observe(el,{box:'border-box'})}catch{overlayObserver.observe(el)}}
if(typeof MutationObserver==='function'){
 const layoutObserver=new MutationObserver(measureGemOverlay);
 layoutObserver.observe(document.documentElement,{attributes:true,attributeFilter:['style','data-gem-keyboard']});
 layoutObserver.observe(root,{attributes:true,attributeFilter:['data-gem-inline-settings']});
}
window.addEventListener('resize',measureGemOverlay);window.visualViewport?.addEventListener('resize',measureGemOverlay);measureGemOverlay();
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
function recordMsg(text,kind,meta={}){
 if(!session?.uid||kind==='note')return kind==='note';if(storeInvalid)return false;
 threads=mergeJournal(session.uid,threads);const row=activeThread();if(!row)return false;
 const ts=Date.now(),journalId=newId(),message={text,kind:kind==='user'?'user':'assistant',ts,journalId,...(['autonomous','gemini-collab'].includes(meta.engineMode)?{engineMode:meta.engineMode}:{}),...(meta.pendingAction?{pendingAction:meta.pendingAction}:{})};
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
const animations=['flap','float','spin','fold'];let lastMotion=0,flightTimer=null,flightRequest=null,idleMotionTimer=null,angelTimer=null,workAppearance=-1;
function pulseEgg(motion=animations[lastMotion++%animations.length]){
 const egg=q('.gem-egg');if(!egg||root.dataset.flight==='true'||window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return;
 delete egg.dataset.motion;void egg.offsetWidth;egg.dataset.motion=motion;safeClear(eggTimer);eggTimer=safeDelay(()=>delete egg.dataset.motion,3700)
}
function triggerWakeToEgg(){pulseEgg('float')}
function resetIdleSleep(){safeClear(idleTimer);safeClear(idleMotionTimer);if(current==='chat'&&!controller){idleTimer=safeDelay(()=>{if(current==='chat'&&!controller)state('sleep')},IDLE_SLEEP_MS);idleMotionTimer=safeDelay(()=>{if(current==='chat'&&!controller)pulseEgg()},18000)}}
function standbyAngel(){safeClear(angelTimer);root.dataset.angelScene='standby'}
function welcomeAngel(){safeClear(angelTimer);root.dataset.angelScene='awake';angelTimer=safeDelay(standbyAngel,3000)}
function syncFlight(name){safeClear(flightTimer);delete root.dataset.flight;flightRequest=null;
 if(name==='sleep'||name==='thinking'){standbyAngel();return}
 if(name==='work'||name==='reminder'){
  if(workAppearance!==generation){workAppearance=generation;welcomeAngel()}return
 }
 if(name==='chat'&&workAppearance===generation)standbyAngel()
}
let voiceStatus='',taskDetail='',switching=false;
function engineLabel(){return engineMode==='gemini-collab'?'Gemini':'Gem'}
function syncEngine(){
 const placeholder=engineMode==='gemini-collab'?t('给 Gemini 发消息…','Message Gemini…'):t('给 Gem 发消息…','Message Gem…');input.placeholder=placeholder;input.setAttribute('aria-label',placeholder);
 const label=q('[data-engine-status]');if(label)label.textContent=engineLabel();const status=q('[data-work-status]');if(status)status.textContent=voiceStatus||taskDetail|| (root.dataset.finished==='true'?t('任务已完成','Completed'):({chat:t('等待指令','Ready'),thinking:t('正在处理请求…','Processing…'),work:t('正在执行任务…','Working…'),reminder:t('正在处理提醒…','Processing reminder…'),sleep:t('等待指令','Ready')}[current]));
 q('.gem-identity')?.setAttribute('aria-label',engineLabel()+' · '+stateNames[current]);
 root.querySelectorAll('[data-engine-mode]').forEach(b=>{b.setAttribute('aria-pressed',String(b.dataset.engineMode===engineMode));b.disabled=!!controller||switching})
}
function applyEngine(mode){if(!['autonomous','gemini-collab'].includes(mode))return false;engineMode=mode;syncEngine();return true}
async function requestEngine(mode){
 if(controller||switching||!session||window.GoldyGemInput?.isBusy?.())return false;
 panel.hidden=true;switching=true;syncEngine();
 try{const result=await window.parent.GoldyMemoryJMHost?.selectMode(window,mode);
 if(result==='selected')return applyEngine(mode);
 if(result==='binding')return false;
 notify(t('暂时无法切换引擎，请稍后重试。','Cannot switch engines right now. Try again.'));return false}
 catch{notify(t('引擎状态暂未确认，请重试。','Engine status could not be verified.'))}
 finally{switching=false;syncEngine()}
}
function state(name){
  if(name!=='chat')delete root.dataset.finished;
  if(!Object.hasOwn(stateNames,name))throw new Error('Invalid state');
  const prev=current;current=name;if(name==='chat'||name==='sleep')taskDetail='';root.dataset.state=name; q('[data-auto-status]')?.replaceChildren(stateNames[name]); syncFlight(name);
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
    try{Promise.resolve(active.setState(name,{opacity:root.dataset.angelScene==='awake'?1:0})).catch(fallback)}catch{fallback()}
  }
}

// ---- Reuse main website's unified GoldyAudio component (constructor -> instance.start(items, options), zero duplicate TTS cache) ----
let activeSpeakBtn=null,voicePlayer=null,pendingSpeak=null;
// The parent supplies only the active verified Memory account; no tokens persist in this iframe.
window.GoldyAccount=Object.freeze({state:()=>window.parent.GoldyMemoryJMHost?.voiceAccount(window)||null});
function stopSpeech(){
  pendingSpeak=null;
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
    if(window.GoldyGemInput?.isBusy?.()){notify(t('录音或转写进行中，完成后可以朗读。','Recording or transcription is active. Playback is available afterward.'));return;}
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
    try{if(navigator.audioSession)navigator.audioSession.type='playback'}catch{}
    voicePlayer.unlock();Promise.resolve(voicePlayer.start(items,{privacy:publicText?'public':'private',title:'Gem · Goldy AI'})).catch(voicePlayer.onError);
  });speakButton.dataset.speak='';bar.appendChild(speakButton);
  bar.appendChild(mk(t('复制','Copy'),cIcon,async(b)=>{
    try{await navigator.clipboard.writeText(text);const sp=b.querySelector('span');if(sp){const old=sp.textContent;sp.textContent=t('已复制','Copied');setTimeout(()=>{sp.textContent=old},1200)}}catch{}
  }));
  bar.appendChild(mk(t('分享','Share'),shIcon,async()=>{
    try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);if(notice)notice.textContent=t('已复制分享内容','Copied to share')}}catch{}
  }));
  return bar;
}

function cleanReply(text){return String(text).replace(/^(?:你好[！!，,\s]*)?我是\s*Goldy AI\s*协作大脑[。！!，,：:\s]*/i,'').replace(/no_local_model_configured/g,t('尚未配置本机语言模型','No local language model configured')).replace(/^\[(?:自主规则引擎|协作模式|双引擎协作|本机保存状态)[^\]\n]*\]\s*/,'').replace(/^你好呀！我是 JM（自主规则引擎运行中）。.*$/,'你好呀！今天有什么需要我帮你记住的吗？')}
function author(mode){const el=document.createElement('span');el.className='gem-author';el.textContent=mode==='gemini-collab'?'Gemini':mode==='autonomous'?'Gem':t('历史回复 · 引擎未记录','Earlier reply · engine unknown');return el}
function append(text,kind='',skipPersist=false,meta={engineMode}){if(kind!=='user'&&kind!=='note'&&kind!=='notice')text=cleanReply(text);
  const pin=kind==='user'||nearChatEnd();
  const p=document.createElement('p');p.className='gem-msg '+kind;p.textContent=text;
  if(kind!=='user'&&kind!=='note'&&kind!=='notice'&&typeof document.createElement==='function'&&chat.appendChild){
    const w=document.createElement('div');w.className='gem-msg-wrap';
    w.appendChild(author(meta.engineMode));w.appendChild(p);w.appendChild(makeActBar(text));
    chat.appendChild(w);
  }else if(kind==='notice'){const w=document.createElement('div');w.className='gem-msg-wrap';w.append(author(meta.engineMode),p);chat.appendChild(w);
  }else{
    chat.appendChild(p);
  }
  if(pin)chat.scrollTop=chat.scrollHeight;
  if(!skipPersist)recordMsg(text,kind,meta);
  return p.parentNode?.querySelector?.('[data-speak]')||null;
}
// App feedback is a normal non-persisted assistant chat message, not a banner.
function notify(message){if(!message)return;return append(String(message),'notice',true)}
function ask(message,choices,signal){
 return new Promise(resolve=>{if(signal?.aborted){resolve(false);return}
 const p=document.createElement('p');p.className='gem-msg notice';p.textContent=message;
 const row=document.createElement('div');row.className='gem-inline-options';const wrap=document.createElement('div');wrap.className='gem-msg-wrap';wrap.append(author(engineMode),p,row);chat.append(wrap);
 let done=false;const finish=value=>{if(done)return;done=true;signal?.removeEventListener('abort',cancel);row.remove();resolve(value)};
 const cancel=()=>finish(false);signal?.addEventListener('abort',cancel,{once:true});
 for(const [label,value] of choices){const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>finish(value);row.append(b)}
 chat.scrollTop=chat.scrollHeight;
 })
}
new MutationObserver(()=>{const message=notice.textContent.trim();if(message){notice.textContent='';notify(message)}}).observe(notice,{childList:true,characterData:true,subtree:true});
function resize(){input.style.height='42px';input.style.height=Math.min(128,Math.max(42,input.scrollHeight))+'px'} // The memory composer keeps a stable height; long input scrolls.
function update(){input.disabled=!preview&&!session;send.disabled=(!input.value.trim()&&!window.GoldyGemInput?.canFinish?.())||(!preview&&!verifiedCaps.has('text'))||!!controller||storeInvalid;syncEngine()}
function abort(){generation++;standbyAngel();workAppearance=-1;taskDetail='';delete root.dataset.finished;safeClear(idleTimer);safeClear(wakeTimer);safeClear(eggTimer);safeClear(autoSleepTimer);safeClear(seqTimer1);safeClear(seqTimer2);safeClear(idleMotionTimer);safeClear(flightTimer);delete root.dataset.flight;if(controller)controller.abort();controller=null;update()}
function syncOnboardCard(){root.dataset.bound=String(verifiedCaps.has('text'))}
function clear(){abort();stopSpeech();chat.querySelectorAll('.gem-msg,.gem-msg-wrap').forEach(x=>{if(!x.querySelector?.('[data-greeting]'))x.remove()});syncOnboardCard();state('chat');chat.scrollTop=0;notice.textContent=''}
function ensureThread(){let row=activeThread();if(row)return row;row={id:newId(),title:t('新对话','New chat'),messages:[],created:Date.now(),updated:Date.now()};threads.push(row);conversationId=row.id;if(session?.uid&&!storeInvalid)journalWrite(session.uid,{kind:'create',threadId:row.id,title:row.title,created:row.created,ts:row.created});return row}
function switchThread(id,{create=false}={}){
 if(!session||controller||(create&&storeInvalid)||window.GoldyGemInput?.canLeave?.()===false)return false;
 if(!create&&!threads.some(x=>x.id===id&&!x.deleted))return false;
 if(conversationId)saveDraft(session.uid,input.value);window.GoldyGemInput?.reset?.();
 if(create){conversationId=null;ensureThread()}else{conversationId=id}
 clear();const row=activeThread();(row?.messages||[]).forEach(m=>{if(typeof m.text==='string')append(m.text,m.kind==='user'?'user':'',true,m)});
 input.value=loadDraft(session.uid);resize();chat.scrollTop=chat.scrollHeight;persistThreads();window.GoldyGemInput?.setContext?.(session.uid,conversationId);window.GoldyGemInput?.renderCards?.();syncOnboardCard();renderThreads();update();return true
}
function deleteThread(id){if(!session||controller||storeInvalid||window.GoldyGemInput?.canLeave?.()===false)return;const row=threads.find(x=>x.id===id&&!x.deleted);if(!row)return;row.deleted=Date.now();if(!journalWrite(session.uid,{kind:'delete',threadId:id,ts:row.deleted})){delete row.deleted;renderThreads();return}persistThreads();if(id===conversationId){const next=threads.find(x=>!x.deleted);switchThread(next?.id,{create:!next})}else{persistThreads();renderThreads()}}
function renderThreads(){
 const rows=threads.filter(x=>!x.deleted&&x.id&&Array.isArray(x.messages)).sort((a,b)=>(b.updated||0)-(a.updated||0)),term=(q('[data-history-search]')?.value||'').trim().toLowerCase();
 function list(host,items){if(!host)return;host.replaceChildren();for(const row of items){const w=document.createElement('div');w.className='gem-history-item';const open=document.createElement('button');open.type='button';open.textContent=row.title||t('新对话','New chat');open.title=open.textContent;open.setAttribute('aria-current',String(row.id===conversationId));open.addEventListener('click',()=>{if(switchThread(row.id))showDrawer(false)});const del=document.createElement('button');del.type='button';del.textContent='×';del.setAttribute('aria-label',t('删除对话 ','Delete chat ')+open.textContent);del.addEventListener('click',()=>deleteThread(row.id));w.append(open,del);host.append(w)}}
 list(q('[data-history-list]'),rows.filter(row=>!term||(row.title||'').toLowerCase().includes(term)||row.messages.some(m=>typeof m?.text==='string'&&m.text.toLowerCase().includes(term))));const recent=q('[data-recent]');list(recent,rows);
 const messages=activeThread()?.messages||[], last=messages.at(-1), context=messages.slice(-4).map(m=>m.text).join('\n');
 if(!last||!recent)return;
 const suggestions=[];
 const add=(label,prompt)=>suggestions.push([label,prompt]);
 if(/提醒|明天|日程|会议|remind|tomorrow|appointment/i.test(context))add(t('设置提醒','Set reminder'),t('提醒我：','Remind me to: '));
 if(/待办|任务|清单|todo|task|checklist/i.test(context))add(t('创建待办','Create to-do'),t('创建待办：','Create a todo: '));
 if(/记忆|记事|保存|记录|笔记|memory|remember|note/i.test(context))add(t('查找记忆','Find memory'),t('查找：','Search: '));
 if(last.kind==='assistant'&&last.text.length>55&&!/未能|失败|无法|not available|failed/i.test(last.text)){
 add(t('写入记忆','Save to memory'),t('写记事：','Save a note: ')+last.text.slice(0,1800));
 if(/方案|报告|文章|文档|report|document|draft/i.test(context))add(t('保存文档','Save document'),t('创建文档：','Create a document: ')+last.text.slice(0,18000));
 }
 for(const [label,prompt] of suggestions.slice(0,3).reverse()){const b=document.createElement('button');b.type='button';b.className='gem-suggestion';b.textContent='✦ '+label;b.onclick=()=>{if(controller||input.disabled||window.GoldyGemInput?.isBusy?.())return;if(input.value.trim()&&input.value!==prompt){notify(t('先保留你当前的草稿；清空或发送后再使用快捷指令。','Your existing draft is preserved. Clear or send it before using a shortcut.'));return}input.value=prompt;input.dispatchEvent(new Event('input',{bubbles:true}));input.focus()};recent.prepend(b)}

}
let preparingSend=false;
async function submit(){
 if(preparingSend||controller)return;
 preparingSend=true;try{if(window.GoldyGemInput?.isBusy?.()&& !await window.GoldyGemInput.finishForSubmit())return;}finally{preparingSend=false}
  const text=input.value.trim();if(!text||send.disabled)return;const submittedThread=conversationId,submittedEngine=engineMode,recentMessages=(activeThread()?.messages||[]).slice(-4);
  if(!preview&&(!provider||!session||!verifiedCaps.has('text')))return;
  if(!preview&&!recordMsg(text,'user',{engineMode:submittedEngine})){saveDraft(session.uid,input.value);notice.textContent=t('本机对话尚未保存，草稿保留，请先恢复存储后再发送。','Chat not yet saved locally. Draft retained; restore storage before sending.');return}
  standbyAngel();append(text,'user',!preview);input.value='';saveDraft(session?.uid||null,'');resize();
  if(preview){
    append(t('本地预览：消息未发送至 Gemini。','Local preview: message was not sent to Gemini.'),'note');
    state('chat');update();return;
  }
  const token=++generation,identity=session,aborter=new AbortController();controller=aborter;state('thinking');update();
  try{
    const result=await provider.send({text,recentMessages,uid:identity.uid,sessionVersion:identity.version,signal:aborter.signal,confirm:async message=>{taskDetail=t('等待你确认…','Awaiting your confirmation…');syncEngine();return ask(message,[[t('确认执行','Confirm'),true],[t('取消','Cancel'),false]],aborter.signal)},onStatus:message=>{if(token===generation&&identity===session&&!aborter.signal.aborted){taskDetail=String(message);syncEngine()}},onState:name=>{if(token===generation&&identity===session&&!aborter.signal.aborted&&['thinking','work','reminder','chat'].includes(name))state(name)}});
    if(token!==generation||identity!==session||aborter.signal.aborted)return;
    if(typeof result?.text!=='string'||!result.text.trim())throw Error('Invalid reply');
    const speak=append(cleanReply(result.text),'',false,{engineMode:submittedEngine,pendingAction:result.pendingAction});
    if(result.ok!==false&&submittedThread===conversationId){try{await window.GoldyGemInput?.commitDraft?.()}catch{notice.textContent=t('附件仍保留在本机草稿中。','Attachments remain in the local draft.')}if(token!==generation||identity!==session||aborter.signal.aborted)return;window.GoldyGemInput?.renderCards?.();if(autoSpeak&&speak){if(window.GoldyGemInput?.isBusy?.())pendingSpeak=speak;else speak.click()}}
    if(result.actionResult?.committed){root.dataset.finished='true';q('[data-auto-status]')?.replaceChildren(t('已完成','Completed'))}
  }catch(err){
    if(token===generation&&!aborter.signal.aborted)append(t('消息未得到确认，请检查连接。','No confirmed response. Check connection.'),'',false,{engineMode:submittedEngine});
  }finally{
    if(token===generation){controller=null;taskDetail='';if(root.dataset.finished==='true'){current='chat';root.dataset.state='chat';root.dataset.finished='true';update();safeDelay(()=>{if(token===generation&&root.dataset.finished==='true'){delete root.dataset.finished;state('chat')}},1000)}else{state('chat');update()}}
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
root.querySelectorAll('[data-engine-mode]').forEach(b=>b.addEventListener('click',()=>{void requestEngine(b.dataset.engineMode);showDrawer(false)}));
root.querySelectorAll('[data-egg-action]').forEach(b=>b.addEventListener('click',()=>pulseEgg(b.dataset.eggAction)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){panel.hidden=true;showDrawer(false)}});
document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!e.target.closest('[data-settings],.gem-identity'))panel.hidden=true});
window.addEventListener('storage',e=>{if(!session?.uid||storeInvalid||!e.key?.startsWith(journalPrefix(session.uid)))return;threads=mergeJournal(session.uid,threads);renderThreads()});
window.addEventListener('pagehide',()=>{abort();stopSpeech();voicePlayer?.destroy();window.GoldyGemInput?.reset?.()});
window.addEventListener('goldy:gem-recording-start',stopSpeech);

window.GoldyGem=Object.freeze({
  version:2,
  notify,ask,
  reminder(message){const speak=append(message);if(autoSpeak&&speak&&!window.GoldyGemInput?.isBusy?.())speak.click()},
  setVoiceStatus(value){voiceStatus=value||'';update();if(!value&&pendingSpeak&&autoSpeak&&!window.GoldyGemInput?.isBusy?.()){const button=pendingSpeak;pendingSpeak=null;if(button.isConnected)button.click()}},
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
    input.value=loadDraft(session.uid);resize();activeThread()?.messages.forEach(m=>{if(m&&typeof m.text==='string')append(m.text,m.kind==='user'?'user':'',true,m)});chat.scrollTop=chat.scrollHeight;window.GoldyGemInput?.setContext?.(session.uid,conversationId);window.GoldyGemInput?.renderCards?.();renderThreads();
    notice.textContent=storeInvalid?t('历史数据格式待核对，未覆盖原件。','Saved history needs verification; originals not overwritten.'):verifiedCaps.has('text')?'':t('记忆接口尚未就绪','Memory interface not ready');
    syncOnboardCard();syncAuthStatus();update();welcomeAngel();
  },
  unbindProvider(){
    window.GoldyGemInput?.reset?.();window.GoldyGemInput?.setContext?.(null,null);stopSpeech();autoSpeak=false;syncAutoSpeak();
    if(histPanel)showDrawer(false);
    if(histList)histList.textContent='';const search=q('[data-history-search]');if(search){search.value='';search.hidden=true;}
    clear();input.value='';resize();
    provider=null;session=null;threads=[];conversationId=null;storeInvalid=false;renderThreads();verifiedCaps.clear();
    syncOnboardCard();syncAuthStatus();update();
  }
});

// ---- 9:20 UI Controls (history drawer, bilingual toggle, host auth status dialog) ----
const histPanel=q('.gem-history-panel'), histList=q('[data-history-list]');
function showDrawer(show){if(!histPanel)return;histPanel.hidden=!show;q('[data-drawer-backdrop]').hidden=!show;q('[data-history]')?.setAttribute('aria-expanded',String(show));q('[data-chat-search]')?.setAttribute('aria-expanded',String(show));if(show){panel.hidden=true;renderThreads()}}
q('[data-history]')?.addEventListener('click',()=>showDrawer(histPanel.hidden));
q('[data-history-close]')?.addEventListener('click',()=>showDrawer(false));
q('[data-drawer-backdrop]')?.addEventListener('click',()=>showDrawer(false));
q('[data-drawer-new]')?.addEventListener('click',()=>{if(switchThread(null,{create:true}))showDrawer(false)});
q('[data-chat-search]')?.addEventListener('click',()=>{showDrawer(true);const field=q('[data-history-search]');if(field){field.hidden=false;field.focus();renderThreads()}});
q('[data-drawer-search]')?.addEventListener('click',()=>{const field=q('[data-history-search]');field.hidden=!field.hidden;if(!field.hidden)field.focus();else{field.value='';renderThreads()}});
q('[data-history-search]')?.addEventListener('input',renderThreads);
q('[data-drawer-settings]')?.addEventListener('click',()=>{showDrawer(false);window.parent.GoldyMemoryJMHost?.openSettings(window,'settings')});
function syncAutoSpeak(){const b=q('[data-auto-speak]');b?.setAttribute('aria-pressed',String(autoSpeak));b?.setAttribute('aria-label',autoSpeak?t('关闭自动朗读','Turn off auto-read'):t('开启自动朗读','Turn on auto-read'))}
function enableAutoSpeak(){const u=window.GoldyAccount.state();if(!session||!u?.uid||!u.emailVerified||!window.GoldyPrivateVoice?.allowConsent){notice.textContent=t('请先登录已验证的 Goldy Account。','Sign in to a verified Goldy Account first.');return}window.GoldyPrivateVoice.allowConsent(u.uid);autoSpeak=true;writeStored(session.uid,voiceKey(session.uid),'1');syncAutoSpeak();if(!voicePlayer&&window.GoldyAudio)voicePlayer=new window.GoldyAudio({privateProvider:window.GoldyPrivateVoice?.getAudio});voicePlayer?.unlock()}
q('[data-auto-speak]')?.addEventListener('click',()=>{
 if(autoSpeak){autoSpeak=false;writeStored(session?.uid,voiceKey(session?.uid),'0');stopSpeech();syncAutoSpeak();return}
 const u=window.GoldyAccount.state(),first=!window.GoldyPrivateVoice?.hasConsent?.(u?.uid);
 enableAutoSpeak();
 if(autoSpeak&&first)notify(t('已开启自动朗读。新回复将由现有微软语音服务处理，按账号加密缓存；再点喇叭即可关闭。','Auto-read is on. New replies use the existing Microsoft voice service and account-encrypted cache. Tap the speaker to turn it off.'));
});
function applyLanguage(value){
 const en=value==='en'||String(value).startsWith('en-');document.documentElement.lang=en?'en':'zh-CN';
 Object.assign(stateNames,{chat:t('陪伴','Chat'),thinking:t('思考','Thinking'),work:t('工作','Working'),reminder:t('提醒','Reminder'),sleep:t('待机','Resting')});
 const labels=[['[data-greeting]','你好呀！今天想聊些什么？',"Hi! What would you like to talk about?"],['[data-drawer-new]','新建','New'],['[data-history-search]','搜索对话','Search chats']];
 for(const [sel,zh,english] of labels){const el=q(sel);if(!el)continue;if(el.tagName==='INPUT')el.placeholder=t(zh,english);else el.textContent=t(zh,english)}
 for(const [page,zh,english] of [['notes','记事','Notes'],['important','记忆','Memory'],['jm','Gem','Gem'],['home','我的','Me']]){const el=q('.gem-bottom-nav [data-memory-nav="'+page+'"] span');if(el)el.textContent=t(zh,english)}
 const langBtn=q('[data-lang]');if(langBtn){langBtn.querySelector('span').textContent=en?'EN':'中';langBtn.title=t('切换至 English','Switch to 简体中文');langBtn.setAttribute('aria-label',langBtn.title)}
 const uiLabels=[['[data-history]','历史对话','Chat history'],['[data-new]','新建对话','New chat'],['[data-chat-search]','搜索对话','Search chats'],['[data-drawer-search]','搜索对话','Search chats'],['[data-settings]','设置','Settings'],['[data-history-close]','关闭','Close'],['[data-drawer-backdrop]','关闭历史对话','Close chat history'],['[data-drawer-settings]','我的设置','My settings']];
 for(const [sel,z,e] of uiLabels){const b=q(sel);if(b){b.setAttribute('aria-label',t(z,e));if(sel==='[data-history-close]')b.textContent=t(z,e)}}
 syncAutoSpeak();syncEngine();renderThreads();syncOnboardCard();
}
q('[data-lang]')?.addEventListener('click',()=>{const value=isZh()?'en':'zh';const host=window.parent?.GoldyMemoryJMHost;if(host?.setLanguage&&!host.setLanguage(window,value)){notify(t('暂时无法切换语言。','Could not switch language.'));return}applyLanguage(value)});

function syncAuthStatus(){syncOnboardCard()}

// Attach Speak/Copy/Share bar to initial greeting bubble too
const greetEl=q('[data-greeting]');
if(greetEl&&greetEl.parentNode===chat){
  const gw=document.createElement('div');gw.className='gem-msg-wrap';
  chat.insertBefore(gw,greetEl);gw.appendChild(greetEl);gw.appendChild(makeActBar(greetEl.textContent,true));
}

notice.textContent='';
syncOnboardCard();syncAuthStatus();update();state('chat');welcomeAngel();
})();
