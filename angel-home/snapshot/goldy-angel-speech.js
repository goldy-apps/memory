(()=>{'use strict';
 const root=document.getElementById('home-stage'),home=document.getElementById('home-view');
 if(!root||!home||document.body.dataset.goldyEnglishSurface!=='home'||document.getElementById('goldy-angel-speech'))return;
 const overlay=document.createElement('div');overlay.id='goldy-angel-speech';
 overlay.innerHTML=`<div class="gas-float"><div class="gas-cloud"><svg class="gas-shape" viewBox="0 0 360 190" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="gas-pearl" x1="0" y1="0" x2="1" y2="1"><stop stop-color="var(--gp-metal)" stop-opacity=".4"/><stop offset=".2" stop-color="var(--gp-soft)" stop-opacity=".4"/><stop offset=".4" stop-color="var(--gp-pearl)" stop-opacity=".4"/><stop offset=".57" stop-color="var(--gp-mid)" stop-opacity=".4"/><stop offset=".79" stop-color="var(--gp-champagne)" stop-opacity=".4"/><stop offset="1" stop-color="var(--gp-end)" stop-opacity=".4"/></linearGradient><linearGradient id="gas-rim" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#fff"/><stop offset=".35" stop-color="var(--gp-metal)"/><stop offset=".7" stop-color="var(--gp-champagne)"/><stop offset="1" stop-color="#fff"/></linearGradient></defs><path d="M37 73 C16 40 53 15 83 29 C99 -3 147 2 168 25 C193 -1 238 4 252 30 C282 15 322 30 322 57 C354 68 358 108 332 123 C343 151 312 179 278 166 C258 190 218 186 196 170 C172 190 131 187 111 168 C77 184 42 168 42 145 C5 139 6 91 37 73 Z" fill="url(#gas-pearl)" stroke="url(#gas-rim)" stroke-width="2.5"/><g fill="none" stroke="white" stroke-width="3" stroke-linecap="round"><path d="M46 48 Q59 31 78 39"/><path d="M99 25 Q116 13 137 19"/></g><g fill="#f7df91" stroke="#fff9dc" stroke-width="1"><path class="gas-star" d="M302 19 l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3 Z"/><path class="gas-star" style="animation-delay:1s" d="M20 164 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z"/></g></svg><div class="gas-words" role="status" aria-live="polite"></div></div><span class="gas-tail" aria-hidden="true"></span><span class="gas-tail" aria-hidden="true"></span></div>`;
 home.append(overlay);const words=overlay.querySelector('.gas-words'),tails=overlay.querySelectorAll('.gas-tail');
 const messages=window.GoldyHomeContext?(window.parent.GoldySharedHomeMenu?.messages||{zh:'今天有什么需要我来帮助你的？',en:'How can I help you today?'}):{zh:'欢迎来到魔法英语！\n从今天开始，\n让我陪你一起学英语吧！',en:'Welcome to Goldy Magic English!\nFrom today on,\nlet’s learn English together!'};
 let frame=0,tracked=null,phase='idle',typing=0,cycleTimer=0,lang='';
 const SHOW_MS=30000,HIDE_MS=20000;
 const ro=new ResizeObserver(schedule);ro.observe(home);ro.observe(root);
 function set(n,k,value){const v=Math.round(value*10)/10+'px';if(n.style.getPropertyValue(k)!==v)n.style.setProperty(k,v)}
 function language(){try{return localStorage.getItem(window.GoldyHomeContext?.languageKey||'goldy.english.interface-language')==='en'?'en':'zh'}catch{return 'zh'}}
 function eligible(){const backdrop=document.getElementById('goldy-guide-backdrop');return !document.hidden&&!home.hidden&&(!backdrop||backdrop.hidden);}
 function stop(){clearInterval(typing);clearTimeout(cycleTimer);phase='idle';overlay.removeAttribute('data-visible');overlay.setAttribute('aria-hidden','true');}
 function speak(){if(!eligible()){stop();return}clearInterval(typing);clearTimeout(cycleTimer);phase='visible';lang=language();overlay.toggleAttribute('data-en',lang==='en');overlay.removeAttribute('aria-hidden');overlay.setAttribute('data-visible','');words.textContent='';const chars=Array.from(messages[lang]);let n=0;
  const finish=()=>{clearInterval(typing);words.textContent=messages[lang];cycleTimer=setTimeout(()=>{if(!eligible()){stop();return}phase='gap';overlay.removeAttribute('data-visible');overlay.setAttribute('aria-hidden','true');cycleTimer=setTimeout(speak,HIDE_MS)},SHOW_MS)};
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}typing=setInterval(()=>{words.textContent=chars.slice(0,++n).join('');if(n>=chars.length)finish()},lang==='en'?30:65);
 }
 function align(){frame=0;const img=home.querySelector('#home-companions>.slot-0 img'),r=home.getBoundingClientRect();if(!eligible()||!img||!r.width||!img.clientWidth||!img.clientHeight){if(phase!=='idle')stop();return;}
  if(img!==tracked){if(tracked)ro.unobserve(tracked);tracked=img;ro.observe(img)}
  const ir=img.getBoundingClientRect(),g=window.GoldyCalDress?.geometryFor?.(img.dataset.goldyOutfit),ih=g?.height||1520,b=g?.bounds||[0,28,0,1410];
  // Mouth estimate from the live wardrobe canvas; no modifications to the image or outfit layers.
  const mx=ir.left-r.left+ir.width*(g?g.logicalCenter/g.width:.5),my=ir.top-r.top+ir.height*(b[1]+(b[3]-b[1])*.218)/ih;
  const header=root.querySelector('#goldy-onboarding'),minY=header?header.getBoundingClientRect().bottom-r.top+3:4;
  const w=Math.min(184,Math.max(120,r.width*.45))*.8,h=w*.59;
  const x=Math.max(5,Math.min(r.width-w-5,mx+19))+10,y=Math.max(minY,my-h-22)-5;
  set(overlay,'--gas-x',x);set(overlay,'--gas-y',y);set(overlay,'--gas-w',w);set(overlay,'--gas-h',h);
  const sx=x+w*.18,sy=y+h*.87,ex=mx+12,ey=my-3;
  [0.38,0.76].forEach((t,i)=>{set(tails[i],'--gas-tx',sx+(ex-sx)*t);set(tails[i],'--gas-ty',sy+(ey-sy)*t);set(tails[i],'--gas-size',(i?7:12)*.8)});
  if(phase==='idle')speak();
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(align)}
 new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['style']});
 new MutationObserver(schedule).observe(home,{attributes:true,attributeFilter:['hidden']});
 const companion=home.querySelector('#home-companions');if(companion)new MutationObserver(schedule).observe(companion,{childList:true,subtree:true,attributes:true,attributeFilter:['data-goldy-outfit','data-character','src']});
 const backdrop=document.getElementById('goldy-guide-backdrop');if(backdrop)new MutationObserver(schedule).observe(backdrop,{attributes:true,attributeFilter:['hidden','style','class']});
 for(const e of ['load','resize','pageshow','wm-companions-change'])window.addEventListener(e,schedule);
 window.addEventListener('goldy:languagechange',()=>{if(phase==='visible'&&lang!==language())speak();schedule()});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();else schedule()});
 window.addEventListener('pagehide',stop);
 root.querySelector('.v48-scroll')?.addEventListener('scroll',schedule,{passive:true});
 schedule();
})();
