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
    let scheduled=0,focus=false,restingHeight=win.innerHeight,restingVisible=geometry(vv,win.innerWidth,win.innerHeight).height,keyboardHeld=false,blurAt=null,lastWidth=win.innerWidth;
    function update(){
      scheduled=0;
      const g=geometry(vv,win.innerWidth,win.innerHeight);
      const frame=doc.querySelector?.('.memory-jm-frame');
      // Child focus is the secondary signal if a host focus notification is
      // delayed; a chrome/zoom-only visualViewport change is not a keyboard.
      let childEditing=false;
      try{childEditing=frame?.contentDocument?.activeElement?.matches?.('textarea,input:not([type=button]):not([type=checkbox]):not([type=file]),[contenteditable=true]')===true}catch{}
      const editing=focus||childEditing;
      const unzoomed=!Number.isFinite(vv?.scale)||Math.abs(vv.scale-1)<0.01;
      if(Math.abs(lastWidth-win.innerWidth)>50||!unzoomed){keyboardHeld=false;blurAt=null;restingVisible=g.height;restingHeight=win.innerHeight;lastWidth=win.innerWidth}
      const drop=Math.max(restingVisible-g.height,Math.max(restingHeight,win.innerHeight)-g.height-Math.max(0,restingHeight-restingVisible));
      if(!keyboardHeld&&editing&&unzoomed&&drop>90){keyboardHeld=true;blurAt=null}
      if(keyboardHeld){
        if(editing)blurAt=null;else if(blurAt===null){blurAt=Date.now();win.setTimeout(schedule,2300)}
        if(drop<=18||(!editing&&Date.now()-blurAt>=2200)||!unzoomed){keyboardHeld=false;blurAt=null}
      }
      const keyboard=keyboardHeld&&unzoomed;html.toggleAttribute('data-memory-keyboard',keyboard);
      const p=(key,value)=>html.style.setProperty(key,value+'px');
      p('--memory-vv-top',g.top);p('--memory-vv-left',g.left);
      p('--memory-vv-height',g.height);p('--memory-vv-width',g.width);
      p('--memory-guide-inset',g.guideInset);if(!editing&&!keyboard){restingHeight=Math.max(g.height,win.innerHeight);restingVisible=g.height;}if(frame){try{const child=frame.contentDocument;const safe=win.getComputedStyle(html);child?.documentElement.setAttribute('data-memory-parent-canvas','true');child?.documentElement.style.setProperty('--jm-parent-safe-top',safe.getPropertyValue('--memory-safe-top').trim()||'0px');child?.documentElement.style.setProperty('--jm-parent-safe-bottom',safe.getPropertyValue('--memory-safe-bottom').trim()||'0px');child?.documentElement.setAttribute('data-memory-host-nav','true');const nav=doc.getElementById?.('memory-nav');const navSize=nav?.getBoundingClientRect().height||0;child?.documentElement.style.setProperty('--jm-host-nav-space',keyboard?'0px':navSize>0?navSize+'px':safe.getPropertyValue('--goldy-nav-height').trim()||'0px');child?.documentElement.toggleAttribute('data-gem-keyboard',keyboard)}catch{}}
    }
    function schedule(){if(!scheduled)scheduled=win.requestAnimationFrame(update)}
    win.GoldyMemoryViewportFocus=active=>{if(active&&!focus)restingHeight=Math.max(geometry(vv,win.innerWidth,win.innerHeight).height,win.innerHeight,restingHeight);focus=active;win.GoldyNavViewport?.focusHint?.(active);schedule()};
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
