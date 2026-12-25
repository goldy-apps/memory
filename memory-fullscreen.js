/* Memory fullscreen adapter. Only canvas, outer/inner scroll geometry and existing palette fallback. */
(function(root){
 'use strict';
 function install(win){
  const doc=win.document,html=doc.documentElement,vv=win.visualViewport;
  const syncMode=()=>html.toggleAttribute?.('data-memory-standalone',win.navigator?.standalone===true||win.matchMedia?.('(display-mode: standalone)')?.matches===true);
  syncMode();win.addEventListener('pageshow',syncMode);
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

  win.GoldyMemoryFullscreenResetScroll=()=>{const main=doc.querySelector('body>main[data-memory-fullscreen-scroll]');if(main)main.scrollTop=0;if(doc.body)doc.body.scrollTop=0;win.scrollTo(0,0)};
 }
 if(typeof module!=='undefined'&&module.exports)module.exports={install};else install(root);
})(typeof window!=='undefined'?window:globalThis);
