(()=>{'use strict';try{const synth=window.speechSynthesis;if(synth){synth.cancel();Object.defineProperty(synth,'speak',{configurable:true,value:()=>{}})}}catch{}
const deadline=(p,ms,message)=>{let t;return Promise.race([p,new Promise((_,reject)=>t=setTimeout(()=>reject(Error(message)),ms))]).finally(()=>clearTimeout(t))};
window.WMMicrosoftVoice=class{
 static instances=new Set();
 static foreground=new Set();
 static busy(){return this.foreground.size>0;}
 // Teaching blanks are visual only; preserve real words, punctuation, hyphens and phonemes.
 static speechText(value){
  const text=String(value??'');
  if(!/[_＿﹍﹎﹏]/u.test(text))return text;
  const cleaned=text.replace(/[_＿﹍﹎﹏]+(?:[ \t]+[_＿﹍﹎﹏]+)*/gu,' ').replace(/[ \t]+/g,' ').replace(/ +([,.!?;:，。！？；：])/gu,'$1').trim();
  return /[\p{L}\p{N}]/u.test(cleaned)?cleaned:'';
 }
 static filledText(value,answer){
  const text=String(value??''), blank=/[_＿﹍﹎﹏]+(?:[ \t]+[_＿﹍﹎﹏]+)*/gu;
  const matches=text.match(blank)||[], selected=String(answer??'').trim();
  if(matches.length!==1||!selected)return this.speechText(text);
  const insert=/^(?:不加冠词|零冠词|zero article|no article|∅|Ø)$/iu.test(selected)?'':selected;
  const filled=text.replace(blank,()=>insert);
  return this.speechText(filled).replace(/[ \t]+/g,' ').replace(/ +([,.!?;:，。！？；：])/gu,'$1').trim();
 }
 static voiceFor(locale){let actor='jack_angel';try{const c=window.WMCompanions?.read?.()||JSON.parse(localStorage.getItem('goldy.memory.companions.v1')||'{}');actor=c.slots?.[0]||actor}catch{}const male=['jack_angel','golden_staff_angel','cal_angel'].includes(actor);return String(locale).startsWith('zh')?(male?'zh-CN-YunxiNeural':'zh-CN-XiaoxiaoNeural'):(male?'en-GB-RyanNeural':'en-GB-SoniaNeural')}
 static verifyVoice(response,voice){const actual=response.headers.get('X-Microsoft-Voice');window.WMVoiceDiagnostics={requested:voice,actual,status:response.status,service:response.headers.get('X-Voice-Service')};if(actual!==voice)throw Error('语音服务尚未确认所选音色，请更新语音服务。')}
 static audioMode(type){
  try{
   const session=navigator.audioSession;
   if(!session){window.WMAudioRouteDiagnostics={requested:type,supported:false};return false;}
   session.type=type;
   window.WMAudioRouteDiagnostics={requested:type,actual:session.type,state:session.state};
   return session.type===type;
  }catch(error){
   window.WMAudioRouteDiagnostics={requested:type,error:error.name};
   return false;
  }
 }
 static captureMarker='wm-speech-output-restore';
 static markCapture(){try{sessionStorage.setItem(this.captureMarker,'1')}catch{}}
 static needsOutputRestore(){try{return sessionStorage.getItem(this.captureMarker)==='1'}catch{return false}}
 static restoreOutput(){
  if(window.WMSpeechInput?.Session?.active)return false;
  const afterCapture=this.needsOutputRestore();
  const reset=afterCapture?this.audioMode('auto'):false;
  const switched=this.audioMode('playback');
  const diagnostics=window.WMAudioRouteDiagnostics||{};
  window.WMAudioRouteDiagnostics={...diagnostics,afterCapture,reset,switched};
  return afterCapture;
 }
 static confirmPlayback(afterCapture){
  if(!afterCapture||window.WMSpeechInput?.Session?.active)return;
  try{sessionStorage.removeItem(this.captureMarker)}catch{}
 }
 destroy(){this.cancelPageWarm();this.cancelNext();this.stop();this.prefetchController?.abort();window.WMMicrosoftVoice.instances.delete(this)}
 static stopForMicrophone(){for(const instance of this.instances){instance.cancelNext();instance.stop()}}
 constructor(audio){this.audio=audio;this.token=0;this.repeatAudio=new Map();this.nextAudio=null;this.audioJobs=new Map();this.pageWarm=null;audio.volume=1;audio.muted=false;window.WMMicrosoftVoice.instances.add(this)}
 preload(items){const queue=items.map(([text,locale])=>[WMMicrosoftVoice.speechText(text),locale]).filter(([text])=>text.trim()).slice(0,90);if(this.prefetchController)this.prefetchController.abort();const controller=this.prefetchController=new AbortController();let cursor=0;const run=async()=>{let cache;try{cache=await deadline(caches.open('wordmatch-microsoft-bilingual-v9'),500,'Cache timeout')}catch{}while(cursor<queue.length&&!controller.signal.aborted){if(WMMicrosoftVoice.busy()){await new Promise(r=>setTimeout(r,100));continue;}const [text,requestedLocale]=queue[cursor++],locale=String(requestedLocale).startsWith('en')?'en-GB':requestedLocale,voice=window.WMMicrosoftVoice.voiceFor(locale),key=new URL('./__microsoft_audio_v6432__/'+voice+'/'+encodeURIComponent(text),location.origin+'/english/').href;try{if(cache&&await deadline(cache.match(key),500,'Cache timeout'))continue;const response=await deadline(fetch('https://wordmatch-voice.442599013.workers.dev/tts-cache-v6493',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,locale,voice,lookupOnly:true}),signal:controller.signal}),4500,'Preload timeout');if(!response.ok)continue;window.WMMicrosoftVoice.verifyVoice(response,voice);const blob=await deadline(response.blob(),3500,'Preload body timeout');if(blob.size&&blob.type.startsWith('audio/')&&cache)void cache.put(key,new Response(blob)).catch(()=>{})}catch{}}};void Promise.all([run(),run()])}
 static normalizeSamples(channels){let sum=0,count=0;for(const samples of channels)for(const v of samples)if(Math.abs(v)>.003){sum+=v*v;count++}const rms=count?Math.sqrt(sum/count):0;if(rms<.0001)return channels;const gain=Math.max(1,Math.min(6,.16/rms));return channels.map(samples=>Float32Array.from(samples,v=>{const x=v*gain,a=Math.abs(x);return a<=.8?x:Math.sign(x)*(.8+.18*(1-Math.exp(-(a-.8)/.18)))}))}
 async louder(blob){const Offline=window.OfflineAudioContext||window.webkitOfflineAudioContext;if(!Offline)return {blob,changed:false};const context=new Offline(1,1,24000);const decoded=await context.decodeAudioData(await blob.arrayBuffer());const channels=[];for(let c=0;c<decoded.numberOfChannels;c++)channels.push(decoded.getChannelData(c));const pcm=window.WMMicrosoftVoice.normalizeSamples(channels),n=decoded.length,count=pcm.length,buffer=new ArrayBuffer(44+n*count*2),view=new DataView(buffer);const ascii=(at,text)=>{for(let i=0;i<text.length;i++)view.setUint8(at+i,text.charCodeAt(i))};ascii(0,'RIFF');view.setUint32(4,36+n*count*2,true);ascii(8,'WAVE');ascii(12,'fmt ');view.setUint32(16,16,true);view.setUint16(20,1,true);view.setUint16(22,count,true);view.setUint32(24,decoded.sampleRate,true);view.setUint32(28,decoded.sampleRate*count*2,true);view.setUint16(32,count*2,true);view.setUint16(34,16,true);ascii(36,'data');view.setUint32(40,n*count*2,true);for(let i=0;i<n;i++)for(let c=0;c<count;c++){const v=Math.max(-1,Math.min(1,pcm[c][i]));view.setInt16(44+(i*count+c)*2,v<0?v*32768:v*32767,true)}return {blob:new Blob([buffer],{type:'audio/wav'}),changed:true}}

 stop(){WMMicrosoftVoice.foreground.delete(this);this.token++;this.pendingPlayback=null;this.controller?.abort();this.cancel?.();this.audio.pause();if(this.url)URL.revokeObjectURL(this.url);this.url=null}
 audioKey(text,locale){
  text=WMMicrosoftVoice.speechText(text);
  const voice=window.WMMicrosoftVoice.voiceFor(locale);
  return {voice,key:new URL('./__microsoft_audio_v6432__/'+voice+'/'+encodeURIComponent(text),location.origin+'/english/').href};
 }
 cancelNext(){this.nextAudio?.controller.abort();this.nextAudio=null;}
 remember(key,blob){this.repeatAudio.delete(key);this.repeatAudio.set(key,blob);while(this.repeatAudio.size>16)this.repeatAudio.delete(this.repeatAudio.keys().next().value);}
 async fetchAudio(text,locale,signal){
  text=WMMicrosoftVoice.speechText(text);if(!text.trim())throw Error('No speakable text');
  const started=performance.now(),{voice,key}=this.audioKey(text,locale),cached=this.repeatAudio.get(key);
  if(cached){window.WMVoiceTiming={local:'memory',localMs:performance.now()-started};return cached;}
  const boostedKey=key.replace('__microsoft_audio_v6432__','__microsoft_audio_louder_v6481__');
  const check=()=>{if(signal.aborted)throw new DOMException('Stopped','AbortError')};
  let cache,blob,boosted=false;
  try{
   cache=await deadline(caches.open('wordmatch-microsoft-bilingual-v9'),350,'Cache timeout');
   const local=await deadline(cache.match(boostedKey),350,'Cache timeout');
   boosted=!!local;
   const hit=local||await deadline(cache.match(key),350,'Cache timeout');
   if(hit)blob=await deadline(hit.blob(),600,'Cache read timeout');
  }catch{}
  check();
  window.WMVoiceTiming={local:blob?'browser-cache':'miss',localMs:performance.now()-started};
  if(!blob){
   // Retry one transient error; identical server key joins the existing synthesis job.
   for(let attempt=0;attempt<2;attempt++){
    check();const child=new AbortController(),abort=()=>child.abort();
    signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
    const timer=setTimeout(abort,attempt?12000:22000);
    try{
     const result=await fetch('https://wordmatch-voice.442599013.workers.dev/tts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text,locale,voice,lookupOnly:false}),signal:child.signal});
     if(!result.ok){const e=Error('云端读音暂不可用 HTTP '+result.status);e.status=result.status;throw e;}
     window.WMMicrosoftVoice.verifyVoice(result,voice);
     window.WMVoiceTiming={...window.WMVoiceTiming,server:result.headers.get('Server-Timing'),shared:result.headers.get('X-Audio-Cache'),requestMs:performance.now()-started};
     blob=await result.blob();if(!blob.size||!blob.type.startsWith('audio/'))throw Error('音频数据无效');
     break;
    }catch(e){check();if(attempt||!(e.status===502||e.status===503||e.status===504||e.name==='TypeError'||e.name==='AbortError'))throw e;await new Promise(r=>setTimeout(r,350));}
    finally{clearTimeout(timer);signal.removeEventListener('abort',abort)}
   }
   if(cache)void cache.put(key,new Response(blob)).catch(()=>{});
  }
  check();
  if(!boosted){try{const normalized=await deadline(this.louder(blob),800,'Audio processing timeout');check();blob=normalized.blob;if(cache&&normalized.changed)void cache.put(boostedKey,new Response(blob)).catch(()=>{})}catch{check()}}
  check();this.remember(key,blob);return blob;
 }
 async getAudio(text,locale,signal){
  text=WMMicrosoftVoice.speechText(text);if(!text.trim())throw Error('No speakable text');
  const {key}=this.audioKey(text,locale);if(signal.aborted)throw new DOMException('Stopped','AbortError');
  const ready=this.repeatAudio.get(key);if(ready){window.WMVoiceTiming={local:'memory',localMs:0};return ready;}
  let job=this.audioJobs.get(key);
  if(!job){
   const controller=new AbortController();
   const promise=this.fetchAudio(text,locale,controller.signal).finally(()=>this.audioJobs.delete(key));
   job={promise,controller};this.audioJobs.set(key,job);
  }
  // An individual click or prefetch cancellation must not cancel a shared synthesis job.
  let abort;
  try{return await Promise.race([job.promise,new Promise((_,reject)=>{abort=()=>reject(new DOMException('Stopped','AbortError'));signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort()})])}
  finally{signal.removeEventListener('abort',abort)}
 }
 cancelPageWarm(){this.pageWarm?.abort();this.pageWarm=null;for(const job of this.audioJobs.values())job.controller.abort();}
 warmPage(items){
  if(window.WMVoiceInventory){window.WMVoiceInventory.prioritize(items);return;}
  if(this.pageWarm)return;
  const controller=new AbortController();this.pageWarm=controller;
  const seen=new Set(),queue=[];
  for(const entry of items){if(!entry?.text||!entry.locale)continue;const text=WMMicrosoftVoice.speechText(entry.text);if(!text.trim())continue;const key=this.audioKey(text,entry.locale).key;if(!seen.has(key)){seen.add(key);queue.push({...entry,text})}}
  let cursor=0,paused=false;
  const run=async()=>{while(!controller.signal.aborted&&!paused&&cursor<queue.length){
   // Foreground audio takes priority over starting another background synthesis.
   if(WMMicrosoftVoice.busy()){await new Promise(resolve=>setTimeout(resolve,100));continue;}
   const entry=queue[cursor++];try{await this.getAudio(entry.text,entry.locale,controller.signal)}catch(error){
    if(/429|503/.test(String(error)))paused=true;
   }
  }};
  void run().finally(()=>{if(this.pageWarm===controller)this.pageWarm=null});
 }
 prepareNext(text,locale='en-GB'){
  text=WMMicrosoftVoice.speechText(text);if(!text.trim())return;
  locale=String(locale).startsWith('en')?'en-GB':locale;
  const {key}=this.audioKey(text,locale);
  if(this.repeatAudio.has(key)||this.nextAudio?.key===key)return;
  this.cancelNext();const controller=new AbortController();
  const promise=this.getAudio(text,locale,controller.signal).catch(()=>null);
  this.nextAudio={key,controller,promise};
 }
 async play(text,locale='en-GB',rate=1,onStart=()=>{}){
  rate=window.WMGlobalSettings?.getReadingSpeed?.()??rate;
  this.isLearningNarration=true;
  text=WMMicrosoftVoice.speechText(text);if(!text.trim()){onStart();return;}
  locale=String(locale).startsWith('en')?'en-GB':locale;
  const key=this.audioKey(text,locale).key;
  // Repeat taps while loading share the same playback; an explicit stop still cancels.
  if(this.pendingPlayback?.key===key&&this.pendingPlayback.rate===rate&&!this.controller?.signal.aborted)return this.pendingPlayback.promise;
  this.stop();const token=this.token;this.controller=new AbortController();const signal=this.controller.signal;
  WMMicrosoftVoice.foreground.add(this);for(const instance of WMMicrosoftVoice.instances)instance.prefetchController?.abort();
  const promise=this.startPlayback(text,locale,rate,onStart,token,signal,key);
  this.pendingPlayback={key,rate,promise};
  try{return await promise}finally{if(token===this.token){WMMicrosoftVoice.foreground.delete(this);if(this.pendingPlayback?.promise===promise)this.pendingPlayback=null;}}
 }
 async startPlayback(text,locale,rate,onStart,token,signal,key){
  const playbackRequestedAt=performance.now();
  const check=()=>{if(token!==this.token||signal.aborted)throw new DOMException('Stopped','AbortError')};
  const preparePlayback=window.WMSpeechInput?.preparePlayback;
  // Fetch the audio while the microphone is being released, rather than serially.
  const prepare=Promise.resolve().then(()=>preparePlayback?deadline(preparePlayback(),5000,'麦克风释放超时'):undefined);
  const next=this.nextAudio?.key===key?this.nextAudio:null;
  const load=this.getAudio(text,locale,signal);
  let blob;
  try{[blob]=await Promise.all([load,prepare]);}finally{if(next&&this.nextAudio===next){next.controller.abort();this.nextAudio=null;}}
  check();this.url=URL.createObjectURL(blob);
  return this.playRecovering(this.url,rate,()=>{if(token===this.token)this.pendingPlayback=null;window.WMVoiceTiming={...window.WMVoiceTiming,playStartMs:performance.now()-playbackRequestedAt};onStart();},token,Math.max(90000,text.length*1200/rate));
 }
 async playFile(src,rate=1,onStart=()=>{}){
  this.isLearningNarration=false;
  this.stop();
  const token=this.token;
  WMMicrosoftVoice.foreground.add(this);
  try{if(window.WMSpeechInput?.preparePlayback)await deadline(window.WMSpeechInput.preparePlayback(),5000,'麦克风释放超时');return await this.playRecovering(src,rate,onStart,token,90000);}finally{if(token===this.token)WMMicrosoftVoice.foreground.delete(this);}
 }
 async playRecovering(src,rate,onStart,token,maxDuration){
  let notified=false;const started=()=>{if(!notified){notified=true;onStart();}};
  try{return await this.playSource(src,rate,started,token,maxDuration);}
  catch(error){
   if(token!==this.token||error.name==='AbortError'||error.name==='NotAllowedError'||!error.recoverable||this.isUserPaused?.())throw error;
   // Retry only before audible progress, so a partially heard word is never repeated.
   if(Number(this.audio.currentTime)>.05)throw error;
   this.audio.pause();WMMicrosoftVoice.restoreOutput();
   try{this.audio.load();}catch{}
   return this.playSource(src,rate,started,token,maxDuration);
  }
 }
 playSource(src,rate,onStart,token,maxDuration){
  const check=()=>{if(token!==this.token)throw new DOMException('Stopped','AbortError')};
  check();
  const a=this.audio;a.src=src;a.volume=1;a.muted=false;a.playbackRate=rate;
 return new Promise((resolve,reject)=>{let watchdog,settled=false;const clean=()=>{clearInterval(watchdog);a.onended=null;a.onerror=null;this.cancel=null};const done=e=>{if(settled)return;settled=true;clean();e?(a.pause(),reject(e)):resolve()};this.cancel=()=>done(new DOMException('Stopped','AbortError'));a.onended=()=>done();a.onerror=()=>done(Object.assign(Error('音频播放失败，请重试'),{recoverable:true}));let elapsed=0,stalled=0,lastTime=-1;watchdog=setInterval(()=>{if(this.isUserPaused?.()){stalled=0;return}elapsed+=1000;const now=Number(a.currentTime)||0;if(now>lastTime+.01){stalled=0;lastTime=now}else stalled+=1000;if(stalled>=5000||elapsed>maxDuration){a.pause();done(Object.assign(Error('播放中断，请点击喇叭重试'),{recoverable:stalled>=5000}))}},1000);deadline(Promise.resolve().then(()=>{check();const afterCapture=window.WMMicrosoftVoice.restoreOutput();return Promise.resolve(a.play()).then(()=>{if(token===this.token&&!a.paused)window.WMMicrosoftVoice.confirmPlayback(afterCapture)})}),4000,'播放未启动，请点击音频播放键或重试').then(()=>{if(!settled&&token===this.token)onStart()}).catch(e=>done(Object.assign(Error(e.name==='NotAllowedError'?'请点击下方音频播放键，再重试':e.message),{name:e.name,recoverable:e.name!=='NotAllowedError'&&e.name!=='AbortError'})))});
 }
};
if(['reading','writing'].includes(document.body?.dataset.skill)){
 const restorePlayback=()=>{if(!window.WMSpeechInput?.Session?.active)window.WMMicrosoftVoice.audioMode('playback')};
 restorePlayback();
 window.addEventListener('pageshow',restorePlayback);
}
window.addEventListener('wm-companions-change',()=>{for(const instance of window.WMMicrosoftVoice.instances){instance.cancelPageWarm();instance.stop()}});})();


