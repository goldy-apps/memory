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
    let scheduled=0;
    function update(){
      scheduled=0;
      const g=geometry(vv,win.innerWidth,win.innerHeight);
      const p=(key,value)=>html.style.setProperty(key,value+'px');
      p('--memory-vv-top',g.top);p('--memory-vv-left',g.left);
      p('--memory-vv-height',g.height);p('--memory-vv-width',g.width);
      p('--memory-guide-inset',g.guideInset);const frame=doc.querySelector('.memory-jm-frame');if(frame){try{const child=frame.contentDocument;const active=child?.activeElement?.tagName==='TEXTAREA';child?.documentElement.toggleAttribute('data-gem-keyboard',!!active&&win.innerHeight-g.height>90)}catch{}}
    }
    function schedule(){if(!scheduled)scheduled=win.requestAnimationFrame(update)}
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
