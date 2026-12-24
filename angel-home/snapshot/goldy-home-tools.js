(()=>{'use strict';
 const root=document.getElementById('home-stage');if(!root)return;
 const tools=root.querySelector('.side-tools');if(!tools)return;
 let frame=0,tracked=null,headerTracked=null;
 const ro=new ResizeObserver(schedule);ro.observe(root);ro.observe(tools);
 const set=(node,key,value)=>{const v=Math.round(value*100)/100+'px';if(node.style.getPropertyValue(key)!==v)node.style.setProperty(key,v)};
 const read=(node,key)=>parseFloat(node.style.getPropertyValue(key))||0;
 function iconSpacing(){
   for(const button of tools.querySelectorAll('.v48-tool')){
     const icon=button.querySelector('.v48-tool-icon');if(!icon||!icon.clientHeight)continue;
     const prior=read(icon,'--goldy-tool-icon-lift');
     const free=icon.getBoundingClientRect().top+prior-button.getBoundingClientRect().top-(parseFloat(getComputedStyle(button).borderTopWidth)||0);
     set(icon,'--goldy-tool-icon-lift',Math.max(0,free/2));
   }
 }
 function imageTop(img){const ip=img.offsetParent,ir=ip?.getBoundingClientRect();return ir?ir.top+ip.clientTop-ip.scrollTop+img.offsetTop:img.getBoundingClientRect().top}
 function align(){
   frame=0;iconSpacing();
   const img=root.querySelector('#home-companions>.slot-0 img'),parent=tools.offsetParent;
   if(!img||!parent||!img.clientHeight||!img.clientWidth)return;
   if(tracked!==img){if(tracked)ro.unobserve(tracked);tracked=img;ro.observe(img)}
   const header=root.querySelector('#goldy-onboarding .goldy-header-languages');
   if(header&&header!==headerTracked){if(headerTracked)ro.unobserve(headerTracked);headerTracked=header;ro.observe(header)}
   const outfit=img.dataset.goldyOutfit;
   const geo=window.GoldyCalDress?.geometryFor?.(outfit);
   const height=geo?.height||(outfit==='new'?1568:1520),halo=geo?.bounds?.[1]??(outfit==='new'?76:28);
   const head=outfit==='new'?148:100;
   // Header is outside the world scroller. Use its actual bottom at rest,
   // and the unanimated canvas geometry, so scrolling never moves the angel.
   if((header&&header.getBoundingClientRect().height)||window.GoldyHomeContext){
     const scroll=root.querySelector('.v48-scroll');
     const oldLift=read(root,'--goldy-angel-lift');
     const naturalHalo=imageTop(img)+oldLift+(scroll?.scrollTop||0)+img.clientHeight*halo/height;
     const headerBottom=header?.getBoundingClientRect().height?header.getBoundingClientRect().bottom:root.getBoundingClientRect().top;
     const lift=document.body.dataset.goldyEnglishSurface==='home'?naturalHalo-(headerBottom+48):Math.max(0,naturalHalo-(headerBottom+8));
     const previous=read(root,'--goldy-angel-lift');set(root,'--goldy-angel-lift',lift);
     if(window.GoldyHomeContext&&Math.abs(previous-lift)>.01)window.dispatchEvent(new Event('goldy:home-geometry'));
   }
   const pr=parent.getBoundingClientRect();
   const target=imageTop(img)+img.clientHeight*head/height-pr.top-parent.clientTop+parent.scrollTop;
   if(document.body.dataset.goldyEnglishSurface!=='home')set(tools,'--goldy-head-tools-top',Math.max(0,target));
   if(document.documentElement.dataset.goldySafariChrome==='english'&&img.dataset.goldyCalDress==='1'&&geo?.bounds){
     const foot=imageTop(img)+img.clientHeight*geo.bounds[3]/height;
     const cat=root.querySelector('#home-companions>.slot-1[data-character="ice_cat"]');
     if(cat&&cat.offsetParent&&cat.offsetHeight){
       const old=read(root,'--goldy-cat-lift');
       const cp=cat.offsetParent,cr=cp.getBoundingClientRect();
       const bottom=cr.top+cp.clientTop-cp.scrollTop+cat.offsetTop+cat.offsetHeight;
       // Align the pet's unchanged box bottom with the angel's visible feet.
       set(root,'--goldy-cat-lift',Math.max(0,old+bottom-foot));
     }
     const stats=root.querySelector('.v48-stats'),sp=stats?.offsetParent;
     if(sp){const sr=sp.getBoundingClientRect();set(root,'--goldy-stats-top',Math.max(0,foot+8-sr.top-sp.clientTop+sp.scrollTop));}
   }
 }
 function schedule(){if(!frame)frame=requestAnimationFrame(align)}
 new MutationObserver(schedule).observe(root.querySelector('#home-companions')||root,{childList:true,subtree:true,attributes:true,attributeFilter:['data-goldy-outfit','data-character']});
 for(const e of ['resize','pageshow','wm-companions-change','goldy:languagechange','load'])window.addEventListener(e,schedule);
 schedule();
})();

