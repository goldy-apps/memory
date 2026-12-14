/* Goldy Marketing: feedback for language-locked controls only. */
(()=>{'use strict';
 if(document.body.dataset.goldyHeaderApp!=='memory')return;
 const panel=document.getElementById('goldy-coachmark');
 const body=document.getElementById('mkt-custom-body');
 const languages=document.querySelector('#goldy-language-header-sample .goldy-header-languages');
 if(!panel||!body||!languages)return;
 const style=document.createElement('style');
 style.textContent=`
 body.goldy-language-required #goldy-coachmark[data-mkt-visual="first"] #mkt-custom-body :is(button,input):disabled,
 body.goldy-language-required #goldy-coachmark[data-mkt-visual="first"] #mkt-custom-body button:disabled *{pointer-events:none!important}
 #goldy-marketing-language-hint{position:fixed;z-index:2147483640;box-sizing:border-box;max-width:calc(100vw - 24px);padding:8px 12px;border-radius:10px;background:var(--ga-ink,#306b50);color:#fff;text-align:center;font:500 14px/1.35 system-ui,-apple-system,sans-serif;pointer-events:none;box-shadow:0 2px 8px #0002}
 #goldy-marketing-language-hint[hidden]{display:none!important}
 #goldy-marketing-language-hint span{display:block;font-size:12px;font-weight:400}
 #goldy-marketing-language-hint::after{content:'';position:absolute;left:var(--hint-arrow,50%);top:100%;transform:translateX(-50%);border:7px solid transparent;border-top-color:var(--ga-ink,#306b50);border-bottom:0}
 #goldy-marketing-language-hint[data-below="true"]::after{top:auto;bottom:100%;border-top:0;border-bottom:7px solid var(--ga-ink,#306b50)}
 `;
 document.head.append(style);
 const hint=document.createElement('div');hint.id='goldy-marketing-language-hint';hint.hidden=true;hint.setAttribute('role','status');hint.setAttribute('aria-live','polite');
 const zh=document.createElement('div');zh.lang='zh-Hans';zh.textContent='请先选择语言';
 const en=document.createElement('span');en.lang='en';en.textContent='Please select your language first.';hint.append(zh,en);document.body.append(hint);
 const locked=()=>document.body.classList.contains('goldy-language-required')&&!panel.hidden&&panel.dataset.mktVisual==='first';
 const inside=(el,x,y)=>{const r=el.getBoundingClientRect();return r.width>0&&r.height>0&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom};
 function hit(e){
  if(!locked()||!body.contains(e.target))return false;
  // Disabled controls stay natively disabled. Pointer hit-testing on their parent
  // detects an attempted tap without enabling a form, action, or keyboard input.
  return [...body.querySelectorAll('button:disabled,input:disabled')].some(el=>inside(el.closest('.mkt-field')||el,e.clientX,e.clientY));
 }
 function position(){
  if(hint.hidden)return;
  if(!locked()){hint.hidden=true;return}
  const r=languages.getBoundingClientRect(),w=hint.offsetWidth,h=hint.offsetHeight;
  const center=r.left+r.width/2,left=Math.max(8,Math.min(center-w/2,window.innerWidth-w-8));
  const below=r.top-h-8<8;
  hint.dataset.below=String(below);hint.style.left=left+'px';hint.style.top=(below?r.bottom+8:r.top-h-8)+'px';
  hint.style.setProperty('--hint-arrow',Math.max(10,Math.min(w-10,center-left))+'px');
 }
 function show(){
  if(!locked())return;
  const r=languages.getBoundingClientRect();
  if(r.top<8||r.bottom>window.innerHeight-8)languages.scrollIntoView({block:'nearest',inline:'nearest'});
  hint.hidden=false;position();
 }
 let tap=null;
 document.addEventListener('pointerdown',e=>{
  if(e.isPrimary&&e.button===0&&hit(e))tap={id:e.pointerId,x:e.clientX,y:e.clientY};
  else if(e.isPrimary)tap=null;
 },true);
 document.addEventListener('pointercancel',e=>{if(tap?.id===e.pointerId)tap=null},true);
 document.addEventListener('pointerup',e=>{
  if(tap?.id!==e.pointerId)return;
  const start=tap;tap=null;
  if(Math.hypot(e.clientX-start.x,e.clientY-start.y)<=12&&hit(e))show();
 },true);
 // A successful explicit language choice removes this class in the existing header.
 // Do not hide on a failed language save, unrelated taps, or a timer.
 new MutationObserver(()=>{if(!locked()){hint.hidden=true;tap=null}else position()}).observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',position,{passive:true});
 document.addEventListener('scroll',position,{capture:true,passive:true});
})();
