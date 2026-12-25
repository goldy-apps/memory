/* AI记忆 only: geometry, never business data or onboarding eligibility. */
(function(root){
  'use strict';
  function geometry(vv, innerWidth, innerHeight) {
    const n=(value,fallback)=>Number.isFinite(value)&&value>0?value:fallback;
    const height=Math.max(1,n(vv?.height,n(innerHeight,1)));
    const width=Math.max(1,n(vv?.width,n(innerWidth,1)));
    const top=Math.max(0,Number.isFinite(vv?.offsetTop)?vv.offsetTop:0);
    const left=Math.max(0,Number.isFinite(vv?.offsetLeft)?vv.offsetLeft:0);
    return {height,width,top,left,guideInset:Math.max(12,Math.min(64,height*.08))};
  }
  function install(win) {
    const doc=win.document, html=doc.documentElement, vv=win.visualViewport;
    let scheduled=0,focus=false,restingHeight=win.innerHeight;
    // Same palette fallback as English Safari chrome; the image remains the actual canvas.
    const tints={classic:'#FFFFFF',gold:'#FFF0CC',pink:'#F8DEEA',purple:'#EDE2FA',blue:'#DCEBFC',green:'#E0F1E5',sapphire:'#D7E6FC'};
    let priorTint=null,lastTint=null;
    function syncCanvasTint(){
      const body=doc.body;if(!body)return;
      const tint=tints[body.dataset.goldyActiveTheme]||tints.gold;
      html.style.setProperty('--memory-safari-tint',tint);
      const meta=doc.querySelector('meta[name="theme-color"]');
      if(!meta)return;
      const enabled=html.dataset.memoryPage==='home'||html.dataset.memoryGemOpen==='true';
      if(enabled){
        if(priorTint===null)priorTint=meta.content;
        if(meta.content!==tint)meta.content=tint;
        lastTint=tint;
      }else if(priorTint!==null){
        if(meta.content===lastTint)meta.content=priorTint;
        priorTint=lastTint=null;
      }
    }
    if(doc.body){new MutationObserver(syncCanvasTint).observe(doc.body,{attributes:true,attributeFilter:['data-goldy-active-theme']})}
    new MutationObserver(syncCanvasTint).observe(html,{attributes:true,attributeFilter:['data-memory-page','data-memory-gem-open']});
    win.addEventListener('goldy:themechange',syncCanvasTint);
    win.addEventListener('pageshow',syncCanvasTint);
    syncCanvasTint();
    function update(){
      scheduled=0;
      const g=geometry(vv,win.innerWidth,win.innerHeight);
      const keyboard=focus&&Math.max(restingHeight,win.innerHeight)-g.height>90;html.toggleAttribute('data-memory-keyboard',keyboard);
      const p=(key,value)=>html.style.setProperty(key,value+'px');
      p('--memory-vv-top',g.top);p('--memory-vv-left',g.left);
      p('--memory-vv-height',g.height);p('--memory-vv-width',g.width);
      p('--memory-guide-inset',g.guideInset);if(!focus)restingHeight=Math.max(g.height,win.innerHeight);const frame=doc.querySelector?.('.memory-jm-frame');if(frame){try{const child=frame.contentDocument;const safe=win.getComputedStyle(html);child?.documentElement.setAttribute('data-memory-parent-canvas','true');child?.documentElement.style.setProperty('--jm-parent-safe-top',safe.getPropertyValue('--memory-safe-top').trim()||'0px');child?.documentElement.style.setProperty('--jm-parent-safe-bottom',safe.getPropertyValue('--memory-safe-bottom').trim()||'0px');const active=focus||child?.activeElement?.tagName==='TEXTAREA';child?.documentElement.toggleAttribute('data-gem-keyboard',!!active&&Math.max(restingHeight,win.innerHeight)-g.height>90)}catch{}}
    }
    function schedule(){if(!scheduled)scheduled=win.requestAnimationFrame(update)}
    win.GoldyMemoryViewportFocus=active=>{if(active&&!focus)restingHeight=Math.max(geometry(vv,win.innerWidth,win.innerHeight).height,win.innerHeight,restingHeight);focus=active;schedule()};
    win.addEventListener('resize',schedule,{passive:true});
    win.addEventListener('orientationchange',schedule,{passive:true});
    win.addEventListener('pageshow',schedule);
    vv?.addEventListener('resize',schedule,{passive:true});
    vv?.addEventListener('scroll',schedule,{passive:true});
    // Parent visual viewport is authoritative for an embedded chat. Never
    // scroll the parent or call focus() in response to resize.
    update();
  }
  if(typeof module!=='undefined'&&module.exports)module.exports={geometry,install};
  else install(root);
})(typeof window!=='undefined'?window:globalThis);
