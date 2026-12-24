(() => {
'use strict';
const root=document.querySelector('.gem-shell');if(!root)return;
const preview=root.dataset.preview==='true';
const q=s=>root.querySelector(s), chat=q('.gem-chat'), input=q('textarea'), send=q('.gem-send'), panel=q('.gem-panel'), notice=q('.gem-notice');
const isZh=()=>(document.documentElement.lang||'').startsWith('zh');
const t=(a,b)=>isZh()?a:b;
const stateNames={chat:t('陪伴','Chat'),thinking:t('思考','Thinking'),work:t('工作','Working'),reminder:t('提醒','Reminder'),sleep:t('待机','Resting')};
const MAX_HISTORY=50;
function draftKey(uid){return uid?`goldy.memory.jm.draft.v1:${uid}`:'goldy.memory.jm.draft.preview'}
function historyKey(uid){return uid?`goldy.memory.jm.history.v1:${uid}`:null}
function storageFor(uid){try{return uid?window.localStorage:window.sessionStorage}catch{return null}}
function saveDraft(uid,val){const st=storageFor(uid);if(!st)return;try{if(val)st.setItem(draftKey(uid),val);else st.removeItem(draftKey(uid))}catch{}}
function loadDraft(uid){const st=storageFor(uid);if(!st)return'';try{return st.getItem(draftKey(uid))||''}catch{return''}}
function loadHistory(uid){const k=historyKey(uid),st=storageFor(uid);if(!k||!st)return[];try{const a=JSON.parse(st.getItem(k)||'[]');return Array.isArray(a)?a.slice(-MAX_HISTORY):[]}catch{return[]}}
function saveHistory(uid,items){const k=historyKey(uid),st=storageFor(uid);if(!k||!st)return;try{st.setItem(k,JSON.stringify(items.slice(-MAX_HISTORY)))}catch{}}
function recordMsg(text,kind){if(!session?.uid||kind==='note')return;const items=loadHistory(session.uid);items.push({text,kind:kind==='user'?'user':'assistant',ts:Date.now()});saveHistory(session.uid,items)}
let current='chat', renderer=null, provider=null, generation=0, controller=null, session=null, idleTimer=null, wakeTimer=null, eggTimer=null, autoSleepTimer=null, seqTimer1=null, seqTimer2=null, taskAction='hold_egg';

const IDLE_SLEEP_MS=45000;
const verifiedCaps=new Set();
const safeClear=id=>{try{if(typeof clearTimeout==='function'&&id!=null)clearTimeout(id)}catch{}};
const safeDelay=(fn,ms)=>{try{if(typeof setTimeout==='function'){const id=setTimeout(fn,ms);id?.unref?.();return id}}catch{}return null};
function pulseEgg(){const egg=q('.gem-egg');if(!egg||!egg.classList)return;egg.classList.remove('is-touched');void egg.offsetWidth;egg.classList.add('is-touched');safeClear(eggTimer);eggTimer=safeDelay(()=>egg.classList.remove('is-touched'),900)}
function triggerWakeToEgg(){const av=q('.gem-avatar');if(!av||!av.classList)return;av.classList.remove('is-waking-to-egg');void av.offsetWidth;av.classList.add('is-waking-to-egg');safeClear(wakeTimer);wakeTimer=safeDelay(()=>av.classList.remove('is-waking-to-egg'),1200);safeDelay(pulseEgg,520)}
function resetIdleSleep(){safeClear(idleTimer);if(current==='chat'&&!controller){idleTimer=safeDelay(()=>{if(current==='chat'&&!controller)state('sleep')},IDLE_SLEEP_MS)}}

let flightTimer=null,flightFrame=null;
function syncFlight(name){
 const egg=q('.gem-egg'),f=q('.jm-transfer-egg'),anchor=q('.jm-hand-anchor');if(!egg||!f||!anchor)return;
 safeClear(flightTimer);if(flightFrame)cancelAnimationFrame(flightFrame);
 const active=name==='work'||name==='reminder',r=root.getBoundingClientRect(),a=egg.getBoundingClientRect();
 const pos=(x,y,w,h)=>Object.assign(f.style,{left:(x-r.left)+'px',top:(y-r.top)+'px',width:w+'px',height:h+'px'});
 const start=()=>pos(a.left+a.width/2,a.top+a.height/2,a.width,a.height);
 if(active){
  if(f.hidden){f.hidden=false;start();root.dataset.eggMoving='true'}
  f.style.setProperty('--jm-hue',name==='reminder'?'190deg':'155deg');
  flightFrame=requestAnimationFrame(()=>{flightFrame=requestAnimationFrame(()=>{if(current!==name&&root.dataset.finished!=='true')return;const b=anchor.getBoundingClientRect(),w=Math.min(70,root.clientWidth*.20);pos(b.left,b.top-w*.24,w,w)})});
  flightTimer=safeDelay(()=>{if(current!==name&&root.dataset.finished!=='true')return;const b=anchor.getBoundingClientRect(),w=Math.min(70,root.clientWidth*.20);pos(b.left,b.top-w*.24,w,w)},650);
 }else if(!f.hidden){start();flightTimer=safeDelay(()=>{if(current==='work'||current==='reminder')return;f.hidden=true;delete root.dataset.eggMoving},700)}
}
window.addEventListener('resize',()=>{if(current==='work'||current==='reminder')syncFlight(current)});

function state(name){
  if(name!=='chat')delete root.dataset.finished;
  if(!Object.hasOwn(stateNames,name))throw new Error('Invalid state');
  const prev=current;current=name;root.dataset.state=name; q('[data-auto-status]')?.replaceChildren(stateNames[name]); syncFlight(name);
  root.querySelector('.gem-identity').setAttribute('aria-label','Gem · '+stateNames[name]);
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
  if(name==='chat'){resetIdleSleep()}else{safeClear(idleTimer)}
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
  const shIcon='<svg viewBox="0 0 24 24"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/></svg>';
  bar.appendChild(mk(t('朗读','Speak'),sIcon,(b)=>{
    if(preview){if(notice)notice.textContent=t('统一语音尚未接通','Unified voice is not connected');return;}
    if(activeSpeakBtn===b){stopSpeech();return}
    stopSpeech();
    const done=()=>{if(activeSpeakBtn===b){b.classList.remove('is-active');activeSpeakBtn=null}};
    activeSpeakBtn=b;b.classList.add('is-active');
    if(!window.GoldyAudio||!window.WMMicrosoftVoice){done();notice.textContent=t('统一语音暂不可用，请稍后重试。','Unified voice is unavailable. Try again.');return}
    if(!publicText){
      const user=window.GoldyAccount.state();if(!user?.uid||!user.emailVerified||!window.GoldyPrivateVoice?.getAudio){done();notice.textContent=t('请登录已验证的 Goldy Account 后朗读私人内容。','Sign in to a verified Goldy Account for private narration.');return}
      if(!window.GoldyPrivateVoice.hasConsent(user.uid)){
        if(!confirm(t('私人朗读使用现有微软语音服务，音频仅按账号加密缓存，不进入公共缓存。继续？','Private narration uses the existing Microsoft voice service and account-encrypted cache, not public cache. Continue?'))){done();return}
        window.GoldyPrivateVoice.allowConsent(user.uid);
      }
    }
    if(!voicePlayer)voicePlayer=new window.GoldyAudio({privateProvider:window.GoldyPrivateVoice?.getAudio});
    voicePlayer.onState=value=>{if(value==='ready')done()};
    voicePlayer.onError=err=>{done();if(err?.name!=='AbortError')notice.textContent=t('统一语音暂不可用，请稍后重试。','Unified voice is temporarily unavailable. Try again.')};
    const locale=/[\u4e00-\u9fff]/.test(text)?'zh-CN':'en-GB';
    const items=[];for(let i=0;i<text.length;i+=1000)items.push({text:text.slice(i,i+1000),locale});
    voicePlayer.unlock();Promise.resolve(voicePlayer.start(items,{privacy:publicText?'public':'private',title:'Gem · Goldy AI'})).catch(voicePlayer.onError);
  }));
  bar.appendChild(mk(t('复制','Copy'),cIcon,async(b)=>{
    try{await navigator.clipboard.writeText(text);const sp=b.querySelector('span');if(sp){const old=sp.textContent;sp.textContent=t('已复制','Copied');setTimeout(()=>{sp.textContent=old},1200)}}catch{}
  }));
  bar.appendChild(mk(t('分享','Share'),shIcon,async()=>{
    try{if(navigator.share)await navigator.share({text});else{await navigator.clipboard.writeText(text);if(notice)notice.textContent=t('已复制分享内容','Copied to share')}}catch{}
  }));
  return bar;
}

function cleanReply(text){return String(text).replace(/^\[(?:自主规则引擎|协作模式|双引擎协作|本机保存状态)[^\]\n]*\]\s*/,'').replace(/^你好呀！我是 JM（自主规则引擎运行中）。.*$/,'你好呀！我是 Gem。今天有什么需要我帮你记住的吗？')}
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
}
function resize(){input.style.height='42px';input.style.height=Math.min(128,Math.max(42,input.scrollHeight))+'px'} // The memory composer keeps a stable height; long input scrolls.
function update(){input.disabled=!preview&&!verifiedCaps.has('text');send.disabled=!input.value.trim()||(!preview&&!verifiedCaps.has('text'))||!!controller}
function abort(){generation++;delete root.dataset.finished;safeClear(idleTimer);safeClear(wakeTimer);safeClear(eggTimer);safeClear(autoSleepTimer);safeClear(seqTimer1);safeClear(seqTimer2);if(controller)controller.abort();controller=null;update()}
function syncOnboardCard(){const bound=verifiedCaps.has('text');root.dataset.bound=String(bound);const oc=q('[data-onboard-card]');if(oc)oc.hidden=bound||preview}
function clear(){
  abort();
  chat.querySelectorAll('.gem-msg,.gem-msg-wrap').forEach(x=>{if(!x.querySelector?.('[data-greeting]'))x.remove()});
  syncOnboardCard();state('chat');
  
notice.textContent='';
}
async function submit(){
  const text=input.value.trim();if(!text||send.disabled)return;
  if(!preview&&(!provider||!session||!verifiedCaps.has('text')))return;
  append(text,'user');input.value='';saveDraft(session?.uid||null,'');resize();
  if(preview){
    append(t('本地预览：消息未发送至 Gemini。','Local preview: message was not sent to Gemini.'),'note');
    state('chat');update();return;
  }
  const token=++generation,identity=session,aborter=new AbortController();controller=aborter;state('thinking');update();
  try{
    const result=await provider.send({text,uid:identity.uid,sessionVersion:identity.version,signal:aborter.signal,onState:name=>{if(token===generation&&identity===session&&!aborter.signal.aborted&&['thinking','work','reminder','chat'].includes(name))state(name)}});
    if(token!==generation||identity!==session||aborter.signal.aborted)return;
    if(typeof result?.text!=='string'||!result.text.trim())throw Error('Invalid reply');
    append(cleanReply(result.text));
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
q('[data-new]').addEventListener('click',()=>{clear();panel.hidden=true});
q('[data-settings]')?.addEventListener('click',()=>{panel.hidden=true;window.parent.GoldyMemoryJMHost?.openSettings(window,'gem')});
function setTaskAction(a){
  if(a!=='hover'&&a!=='hold_egg')return;
  taskAction=a;root.dataset.taskAction=a;
  try{window.localStorage?.setItem('goldy.gem.task-action.v1',a)}catch{}
  root.querySelectorAll('[data-task-action]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.taskAction===a)));
}
setTaskAction(taskAction);
q('.gem-identity')?.addEventListener('click',()=>{if(current==='sleep')state('chat');pulseEgg()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')panel.hidden=true});
document.addEventListener('pointerdown',e=>{if(!panel.hidden&&!panel.contains(e.target)&&!e.target.closest('[data-settings],[data-memory]'))panel.hidden=true});
window.addEventListener('pagehide',()=>{abort();stopSpeech();voicePlayer?.destroy()});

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
  setTaskAction,
  getTaskAction:()=>taskAction,
  // Host website mounts verified account identity & unified Gemini authorization adapter. No keys stored in Gem.
  bindProvider(adapter,identity,capabilities){
    if(preview)throw Error('Preview has no network provider');
    if(!identity?.uid||!Number.isSafeInteger(identity.version)||typeof adapter?.send!=='function'||!Array.isArray(capabilities))throw Error('Invalid provider');
    clear();
    session=Object.freeze({uid:identity.uid,version:identity.version});
    provider=adapter;
    verifiedCaps.clear();
    if(capabilities.includes('text'))verifiedCaps.add('text');
    input.value=loadDraft(session.uid);
    resize();
    loadHistory(session.uid).forEach(m=>{if(m&&typeof m.text==='string')append(m.text,m.kind==='user'?'user':'',true)});
    notice.textContent=verifiedCaps.has('text')?'':t('记忆接口尚未就绪','Memory interface not ready');
    syncOnboardCard();syncAuthStatus();update();
  },
  unbindProvider(){
    stopSpeech();
    if(histPanel)histPanel.hidden=true;
    if(histList)histList.textContent='';
    clear();input.value='';resize();
    provider=null;session=null;verifiedCaps.clear();
    syncOnboardCard();syncAuthStatus();update();
  }
});

// ---- 9:20 UI Controls (history drawer, bilingual toggle, host auth status dialog) ----
const histPanel=q('.gem-history-panel'), histList=q('[data-history-list]');
q('[data-history]')?.addEventListener('click',()=>{
  if(!histPanel)return;
  if(panel)panel.hidden=true;
  histPanel.hidden=!histPanel.hidden;
  if(!histPanel.hidden&&histList){
    const items=loadHistory(session?.uid||null);
    histList.textContent='';
    if(!items.length){const d=document.createElement('div');d.className='gem-history-item';d.textContent=t('暂无当前账号的历史记录','No saved history for current account');histList.appendChild(d);}
    else{items.slice(-20).reverse().forEach(m=>{const d=document.createElement('div');d.className='gem-history-item';d.textContent=(m.kind==='user'?'You: ':'Gem: ')+m.text;histList.appendChild(d)});}
  }
});
q('[data-history-close]')?.addEventListener('click',()=>{if(histPanel)histPanel.hidden=true});
q('[data-memory]')?.addEventListener('click',()=>{if(histPanel)histPanel.hidden=true;if(panel)panel.hidden=true;window.parent.GoldyMemoryJMHost?.openSettings(window,'gem')});
q('[data-attach]')?.addEventListener('click',()=>{if(notice)notice.textContent=t('附件功能尚未接通，当前仅支持文字对话','Attachments not connected yet; text only')});
let recognition=null;
function stopRecognition(){try{recognition?.abort()}catch{}recognition=null;q('[data-voice]')?.setAttribute('aria-pressed','false')}
q('[data-voice]')?.addEventListener('click',()=>{
 if(recognition){stopRecognition();return}
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Speech){if(notice)notice.textContent=t('当前浏览器不支持网页语音识别，请使用键盘麦克风听写。','Use the keyboard microphone for dictation; browser speech recognition is unavailable.');input.focus();return}
 if(!confirm(t('浏览器语音识别可能将语音交给系统语音服务处理。开始听写？','Browser speech recognition may send audio to the system speech service. Start dictation?')))return;
 stopSpeech();let r;try{r=new Speech()}catch{notice.textContent=t('无法启动识别，请使用键盘听写。','Cannot start recognition. Use keyboard dictation.');return}recognition=r;r.lang=document.documentElement.lang.startsWith('zh')?'zh-CN':'en-AU';r.continuous=false;r.interimResults=false;
 const voice=q('[data-voice]');voice?.setAttribute('aria-pressed','true');if(notice)notice.textContent=t('请说话…','Listening…');
 r.onresult=e=>{if(recognition!==r)return;const text=Array.from(e.results).filter(x=>x.isFinal).map(x=>x[0].transcript).join(' ');if(text){input.value+=(input.value?' ':'')+text;input.dispatchEvent(new Event('input',{bubbles:true}));resize();if(notice)notice.textContent=t('听写已填入，可修改后发送。','Dictation added; edit before sending.')}};
 r.onerror=e=>{if(recognition!==r)return;if(notice)notice.textContent=t('语音识别未成功，请检查麦克风权限或使用键盘听写。','Recognition failed. Check microphone permission or use keyboard dictation.')};
 r.onend=()=>{if(recognition===r){recognition=null;voice?.setAttribute('aria-pressed','false')}};
 try{r.start()}catch{stopRecognition();if(notice)notice.textContent=t('无法启动麦克风，请使用键盘听写。','Microphone unavailable; use keyboard dictation.')}
});
window.addEventListener('pagehide',stopRecognition);document.addEventListener('visibilitychange',()=>{if(document.hidden)stopRecognition()});

q('[data-lang]')?.addEventListener('click',()=>{
  const nextZh=!(document.documentElement.lang||'').startsWith('zh');
  document.documentElement.lang=nextZh?'zh-CN':'en';
  const g=q('[data-greeting]');
  if(g)g.textContent=nextZh?'你好呀！我是 Gem。':"Hi there! I'm Gem.";
  if(input)input.placeholder=nextZh?'给 Gem 发消息…':'Message Gem...';
  const ot=q('[data-onboard-text]');
  if(ot)ot.textContent=nextZh?'当前尚未检测到官网统一 Gemini 授权。请通过官网账号中心完成登录与授权后开始对话：':'Unified site Gemini authorization not detected yet. Sign in and authorize in the main site account center:';
  syncAuthStatus();
});

const authModal=q('[data-auth-modal]'), authStatus=q('[data-auth-status]');
function syncAuthStatus(){if(authStatus)authStatus.textContent=t('自主引擎就绪状态以本机回复为准；Gemini 协作需官网统一授权。','Autonomous engine status is shown in replies; Gemini collaboration needs site authorization.');syncOnboardCard()}
function openUnifiedAuth(){if(panel)panel.hidden=true;if(authModal)authModal.hidden=true;const auth=window.parent?.GoldyGeminiAuth;if(typeof auth?.open==='function'){auth.open();return}window.open('/gem/','_blank','noopener')}
q('[data-onboard-auth]')?.addEventListener('click',openUnifiedAuth);
q('[data-auth-open]')?.addEventListener('click',()=>{if(panel)panel.hidden=true;if(authModal)authModal.hidden=false;syncAuthStatus()});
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
