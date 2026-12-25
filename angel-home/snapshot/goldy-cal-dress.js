/* Goldy Magic English — CAL 1550 wardrobe integration; no course/account/sync changes. */
(()=>{'use strict';
const V='20261214-1746', ROOT='/memory/angel-home/assets/angel-layers-0822/', KEY=window.GoldyHomeContext?.outfitKey||'goldy.english.cal.outfits.v2', CAL='cal_angel', JACK='jack_angel';
// Retired second Jack: old saved selections already use the original Jack slot.
try{localStorage.removeItem(window.GoldyHomeContext?.jackKey||'goldy.english.jack.head.v1')}catch{}
const ACTORS=[CAL,JACK], OUTFITS=['white','gold','new'], valid=v=>OUTFITS.includes(v)?v:'white';
function readPrefs(){
 let prefs={},legacy;
 try{prefs=JSON.parse(localStorage.getItem(KEY)||'{}')||{};legacy=localStorage.getItem(window.GoldyHomeContext?.legacyOutfitKey||'goldy.english.cal.outfit.v1')}catch{}
 return {[CAL]:valid(prefs[CAL]??(legacy==='ivory'?'new':legacy)),[JACK]:valid(prefs[JACK]??(legacy==='ivory'?'new':'white'))};
}
let prefs=readPrefs();const active=()=>window.WMCompanions?.read()?.slots?.[0]===JACK?JACK:CAL;
const selected=(actor=active())=>valid(prefs[actor]);
const setSelected=(actor,mode)=>{prefs={...readPrefs(),[actor]:valid(mode)};try{localStorage.setItem(KEY,JSON.stringify(prefs))}catch{}};
const W=1248,H=1520,OX=64, LOGICAL_W=1086, LOGICAL_H=1448;
// 2100: original logical pixels; existing half-resolution assets remain unchanged.
const WHITE_BODY_DX=-40, CAL_HEAD_DY=5, NEW_BODY_EXTRA_W=200, NEW_BODY_DX=20, NEW_SIDE_W=1364, NEW_TOP=48, NEW_SIDE_H=1608;
function newBodyRect(n,w,h){
 const side=n===3;
 const bw=w+20,bh=h+20,scale=(bw+(side?0:NEW_BODY_EXTRA_W))/bw;
 // Preserve the current collar position, using the corresponding pose anchor.
 const ax=n===3?614:543,ay=n===3?435:n===2?450:420;
 return {x:ax+(-10-ax)*scale+NEW_BODY_DX-(side?30:0),y:ay+(-35-ay)*scale+(side?5:0),w:bw*scale,h:bh*scale};
}
const S=.5, images=new Map(), loading=new Map(), rendered=new Map();
const file=(n)=>ROOT+n+'?v='+(n==='gold-body-side.webp'?'20261216-1923':n==='new-body-side.webp'?'20261216-1719':n.startsWith('cal-head')?'20261214-neck1':V);
const frameNumber=f=>f==='side'?3:f.startsWith('wing2')?2:1;
const headNumber=f=>f==='side'?3:f.endsWith('-blink')?2:1;
// Each entry retains the 0808 transparent canvas and its source rectangle in the atlas.
const sprites={"cal-head-1":["cal-head",543,724,0,207,230,164,44,null],"cal-head-2":["cal-head",543,724,230,69,27,231,123,"cal-head-1"],"cal-head-3":["cal-head-side",543,724,0,179,218,157,35,null],"jack-head-1":["jack-head",543,724,0,147,212,194,54,null],"jack-head-2":["jack-head",543,724,212,156,223,192,54,"jack-head-1"],"jack-head-3":["jack-head-side",543,724,0,155,214,196,55,null],"gold-body-1":["gold-body",338,450,0,329,431,0,16,null],"gold-body-2":["gold-body",338,450,431,333,419,0,16,"gold-body-1"],"gold-body-3":["gold-body-side",543,724,0,543,724,0,0,null],"new-body-1":["new-body",543,724,0,486,531,28,124,null],"new-body-2":["new-body",543,724,531,491,623,23,32,"new-body-1"],"new-body-3":["new-body-side",592,724,0,296,362,0,0,null,592,724],"new-side-halo":["new-body-side",592,724,362,200,80,113,38,null],"white-body-1":["white-body",543,724,0,543,713,0,10,null],"white-body-2":["white-body",543,724,713,543,713,0,10,"white-body-1"],"white-body-3":["white-body-side",543,724,0,543,724,0,0,null],"gold-halo":["halo",273,95,0,238,91,15,0,null],"white-thumb":["wardrobe-thumbs",543,724,0,524,493,0,47,null],"gold-thumb":["wardrobe-thumbs",543,724,493,538,666,0,4,null],"new-thumb":["golden-robe-wardrobe",543,724,0,543,683,0,0,null]};
const atlases=new Map();
function atlas(name){
 if(!atlases.has(name)){
  const img=new Image();img.src=file(name+'.webp');
  atlases.set(name,img.decode().then(()=>img).catch(error=>{atlases.delete(name);throw error}));
 }
 return atlases.get(name);
}
async function load(name){
 if(images.has(name))return images.get(name);
 if(!loading.has(name)){
  const [sheet,w,h,sy,sw,sh,dx,dy,base,dw=sw,dh=sh]=sprites[name];
  const promise=Promise.all([atlas(sheet),base?load(base):null]).then(([source,prior])=>{
   const layer=document.createElement('canvas');layer.width=w;layer.height=h;
   const ctx=layer.getContext('2d');
   if(prior){ctx.drawImage(prior,0,0);ctx.clearRect(dx,dy,sw,sh)}
   ctx.drawImage(source,0,sy,sw,sh,dx,dy,dw,dh);images.set(name,layer);return layer;
  }).catch(error=>{loading.delete(name);throw error});
  loading.set(name,promise);
 }
 return loading.get(name);
}
const headName=(actor,n)=>(actor===JACK?'jack':'cal')+'-head-'+n;
const frameHead=(actor,frame)=>headName(actor,headNumber(frame));
const bodyName=(outfit,n)=>outfit+'-body-'+n;
const blank='data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
// Existing white source has its own halo; 0259 source has no halo. Use the separately supplied gold halo for gold/new, with no edit to the source layer.
function paint(frame,mode,actor){const n=frameNumber(frame),side=n===3;
 const outputScale=S;
 const pad=0;const c=document.createElement('canvas');c.width=(mode==='new'&&side?NEW_SIDE_W:W+2*pad)*outputScale;c.height=(mode==='new'?(side?NEW_SIDE_H:H+NEW_TOP):H)*outputScale;const x=c.getContext('2d');x.scale(outputScale,outputScale);x.translate(OX+pad,mode==='new'?NEW_TOP:0);x.imageSmoothingQuality='high';
 const h=images.get(frameHead(actor,frame)),b=images.get(bodyName(mode,n));
 if(mode!=='white' && !(mode==='new' && side)){const halo=images.get('gold-halo');x.drawImage(halo,side?330:345,20,365,128)}
 const jackSide=actor===JACK&&side;
 const headX=jackSide?-45:0;
 const headY=(actor===CAL&&!side?CAL_HEAD_DY:0)+(jackSide?-20:0);
 if(jackSide){
  // Rotate only Jack's right-facing third head about its neck attachment.
  const pivotX=headX+570,pivotY=headY+450;
  x.save();
  x.translate(pivotX,pivotY);
  x.rotate(-10*Math.PI/180);
  x.translate(-pivotX,-pivotY);
  x.drawImage(h,headX,headY,LOGICAL_W,LOGICAL_H);
  x.restore();
 }else{x.drawImage(h,headX,headY,LOGICAL_W,LOGICAL_H);}
 // 衣服整体放大20（中心不动、上下同时长大）；金羽蓝晶身体水平居中对齐头部中线
 if(mode==='gold'){const scale=1,ay=side?448:428,dy=side?0:30,gw=LOGICAL_W*scale,gh=LOGICAL_H*scale,y0=ay*(1-scale)+dy-25;if(side){
   // Pivot at the waist: the upper garment moves 10 logical pixels forward, without moving the head or halo.
   const bodyX=LOGICAL_W/2-gw/2+30,bodyY=y0-10;
   const waistX=535,waistY=650,upperY=450;
   x.save();
   x.translate(waistX,waistY);
   x.rotate(Math.asin(10/(waistY-upperY)));
   x.translate(-waistX,-waistY);
   x.drawImage(b,bodyX,bodyY,gw,gh);
   x.restore();
  }else{x.drawImage(b,LOGICAL_W/2-gw/2+5,y0-5,gw,gh)}}else if(mode==='new'){const r=newBodyRect(n,b.width/S,b.height/S);if(side){
   // Keep the original halo placement while the replacement body moves.
   const originalScale=(1184+20+NEW_BODY_EXTRA_W)/(1184+20);
   x.drawImage(images.get('new-side-halo'),614+(-10-614)*originalScale+NEW_BODY_DX-30,435+(-35-435)*originalScale,1204*originalScale,1468*originalScale);
  }
  x.drawImage(b,r.x,r.y,r.w,r.h)}else{const bw=b.width/S+20,bh=b.height/S+20;const ox=-10,dy=-35;if(!side){x.drawImage(b,ox,dy,bw,bh)}else{const dx=ox+WHITE_BODY_DX;const sx=130,sy=0,sw=275,sh=108,rx=bw/b.width,ry=bh/b.height;const draw=(a,z,w,h,offset)=>{if(w>0&&h>0)x.drawImage(b,a,z,w,h,offset+a*rx,dy+z*ry,w*rx,h*ry)};draw(0,0,sx,b.height,dx);draw(sx+sw,0,b.width-sx-sw,b.height,dx);draw(sx,sh,sw,b.height-sh,dx);draw(sx,sy,sw,sh,ox)}}
 return c;
}
// Compose half-resolution independent layers only in memory; all geometry uses the original coordinate system.
const layers=(f,o,a)=>[frameHead(a,f),bodyName(o,frameNumber(f)),...(o==='white'?[]:[o==='new'&&f==='side'?'new-side-halo':'gold-halo'])];
function path(frame,mode=selected(),actor=active()){
 mode=valid(mode);if(frame==='thumb')return rendered.get(mode+'-thumb')||'';
 const key=actor+'|'+mode+'|'+(frame==='portrait'?'wing1':frame);
 if(!layers(frame,mode,actor).every(n=>images.has(n)))return '';
 if(!rendered.has(key))rendered.set(key,paint(frame,mode,actor).toDataURL('image/png'));
 return rendered.get(key);
}
async function pathAsync(frame,mode=selected(),actor=active()){
 mode=valid(mode);if(frame==='thumb'){const key=mode+'-thumb';if(!sprites[key])return '';if(!rendered.has(key))rendered.set(key,(await load(key)).toDataURL('image/png'));return rendered.get(key)}
 try{await Promise.all(layers(frame,mode,actor).map(load));return path(frame,mode,actor)}
 catch(e){console.error('Goldy wardrobe asset failed',e);return ''}
}
const sessions=new WeakMap();let installed=false;
function clear(img){const prev=sessions.get(img);if(prev){clearTimeout(prev.expressionTimer);clearInterval(prev.wingTimer);clearInterval(prev.blinkTimer);clearTimeout(prev.closeTimer);sessions.delete(img)}}
function setImage(img,action='idle',actor=CAL){
 if(!img)return;clear(img);const s={mode:selected(actor),wing:1,closed:false};sessions.set(img,s);
 img.dataset.character=actor;img.dataset.goldyCalDress='1';img.dataset.goldyOutfit=s.mode;img.removeAttribute('data-idle-character');img.style.background='';img.style.visibility='visible';img.alt=actor===CAL?'Cal Angel':'Jack';
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 let request=0;
 const draw=()=>{if(sessions.get(img)!==s)return;const turn=++request;
  const turning=['hint','cheer_fist','thumbs_up'].includes(action);
  const frame=turning?'side':'wing'+s.wing+(s.closed?'-blink':'');
  const show=url=>{if(url&&turn===request&&sessions.get(img)===s&&img.getAttribute('src')!==url)img.src=url};
  const cached=path(frame,s.mode,actor);if(cached)show(cached);else void pathAsync(frame,s.mode,actor).then(show)};
 if(!path(action==='idle'?'wing1':'side',s.mode,actor))img.src=blank;
 img.style.animation=action==='idle'&&!reduced()?'v648AngelFloat 4.1s ease-in-out infinite':'';draw();
 if(action!=='idle'||reduced())return;
 const alive=()=>{if(!img.isConnected||sessions.get(img)!==s){clear(img);return false}return true};
 // Unified idle wing cadence: 900ms x 22 ticks, wing2 only at tick 7 (~19.8s), same as legacy pages.
 let tick=0;s.wingTimer=setInterval(()=>{if(!alive()||document.hidden)return;tick=(tick+1)%22;const next=tick===7?2:1;if(s.wing!==next){s.wing=next;draw()}},900);
 s.blinkTimer=setInterval(()=>{if(!alive()||document.hidden)return;if(!path('wing'+s.wing+'-blink',s.mode,actor)){void pathAsync('wing'+s.wing+'-blink',s.mode,actor);return}s.closed=true;draw();s.closeTimer=setTimeout(()=>{s.closed=false;draw()},155)},3500);
}
function lang(){try{return localStorage.getItem(window.GoldyHomeContext?.languageKey||'goldy.english.interface-language')==='en'?'en':'zh'}catch{return 'zh'}}
// Separate angel, wardrobe and pet selectors. Keep original companion ID and unlock state.
function installWardrobe(C){
 const home=document.getElementById('home-stage'),entry=document.getElementById('wardrobe-button'),angel=document.getElementById('characters-button'),tools=entry?.parentElement;
 if(installed||!home||!entry||!angel||!tools)return;installed=true;
 const pet=document.createElement('button');pet.id='goldy-my-pets-button';pet.type='button';pet.className='v48-tool';
 entry.hidden=false;entry.classList.add('v48-tool','goldy-cal-wardrobe-entry');tools.append(entry,pet);
 const style=document.createElement('style');style.textContent=`
 #home-stage #wardrobe-button.goldy-cal-wardrobe-entry,#home-stage #goldy-my-pets-button{display:flex!important;scale:1;transform-origin:top right}
 #home-stage .v48-tool-en[hidden],#home-stage .v48-tool-zh[hidden]{display:none!important}
 .goldy-cal-wardrobe{box-sizing:border-box;width:min(92vw,420px);max-height:85dvh;overflow:auto;border:2px solid var(--v62-edge,#d9a7e9);border-radius:18px;background:var(--v62-light,#fff9f0);color:var(--v62-deep,#795523);padding:14px;font:inherit;box-shadow:0 10px 30px #0003}
 .goldy-cal-wardrobe::backdrop{background:#0006}.goldy-cal-wardrobe header{position:relative;display:flex;justify-content:center;align-items:center;padding:0 30px;margin:0 0 12px}
 .goldy-cal-wardrobe h2{font-size:16px;line-height:1.3;white-space:nowrap;margin:0}.goldy-cal-wardrobe .goldy-cal-close{position:absolute;right:0;top:-6px;border:0;background:none;color:#c8322e;font-size:26px;width:36px;height:36px;padding:0;line-height:1;cursor:pointer}
 .goldy-cal-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.goldy-cal-choice{position:relative;min-width:0;display:flex;flex-direction:column;align-items:center;padding:6px 4px;gap:5px;border:1px solid var(--v62-edge,#d9a7e9);border-radius:10px;background:#fff9;color:inherit;cursor:pointer;font:inherit}
 .goldy-cal-choice-text{min-height:44px;justify-content:center}
 .goldy-cal-choice[aria-pressed=true]{outline:1px solid #32a35d}.goldy-cal-choice[aria-pressed=true]::after{content:'✓';position:absolute;right:6px;top:6px;width:21px;height:21px;border-radius:50%;display:grid;place-items:center;background:#32a35d;color:#fff;font:700 14px/1 sans-serif;z-index:2}.goldy-cal-choice:disabled{opacity:.6;cursor:default}
 .goldy-portrait{display:flex;align-items:flex-end;justify-content:center;width:100%;height:clamp(110px,37vw,165px);min-width:0}.goldy-portrait img{height:100%;width:auto;max-width:100%;object-fit:contain;object-position:center bottom;display:block}.goldy-portrait[data-kind=angel] img{flex:none;max-width:none}.goldy-cal-choice span{font-size:12px;white-space:nowrap}.goldy-cal-wardrobe p{font-size:12px;margin:9px 0 0;text-align:center}
 `;document.head.append(style);
 const dlg=document.createElement('dialog');dlg.className='goldy-cal-wardrobe';dlg.setAttribute('aria-labelledby','goldy-cal-wardrobe-title');
 const header=document.createElement('header'),title=document.createElement('h2'),x=document.createElement('button');title.id='goldy-cal-wardrobe-title';x.type='button';x.className='goldy-cal-close';x.textContent='×';x.onclick=()=>dlg.close();header.append(title,x);const grid=document.createElement('div');grid.className='goldy-cal-grid';dlg.append(header,grid);document.body.append(dlg);
 const labels={zh:{angel:'我的天使',outfit:'装扮',pet:'我的宠物',close:'关闭',white:'初始素装',gold:'金羽蓝晶',new:'金边圣袍',cal_angel:'卡乐天使',jack_angel:'Jack',magic_egg:'魔法金蛋',ice_cat:'魔法小猫',koala:'考拉',phoenix:'小凤凰',locked:'未解锁'},en:{angel:'My Angel',outfit:'Wardrobe',pet:'My Pets',close:'Close',white:'Simple Outfit',gold:'Golden Feathers',new:'Golden Robe',cal_angel:'Cal Angel',jack_angel:'Jack',magic_egg:'Magic Egg',ice_cat:'Magic Cat',koala:'Koala',phoenix:'Phoenix',locked:'Locked'}};
 const icons={outfit:'<path d="M14 7 8 10 3 18l7 4 3-4v15h14V18l3 4 7-4-5-8-6-3c-1 5-11 5-12 0Z"/>',pet:'<circle cx="12" cy="15" r="4"/><circle cx="28" cy="15" r="4"/><path d="M10 16c-4-12 4-16 10-10 6-6 14-2 10 10"/><ellipse cx="20" cy="23" rx="12" ry="11"/><circle cx="16" cy="22" r="1.4" fill="currentColor" stroke="none"/><circle cx="24" cy="22" r="1.4" fill="currentColor" stroke="none"/><ellipse cx="20" cy="27" rx="3" ry="3.4" fill="currentColor" stroke="none"/>'};
 function tool(b,k,en,zh){const enOn=lang()!=='zh';b.setAttribute('aria-label',enOn?en:zh);const icon='<span class="v48-tool-icon"><svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[k]+'</svg></span>',txt='<span class="v48-tool-text"><span class="v48-tool-en"'+(enOn?'':' hidden')+'>'+en+'</span><small class="v48-tool-zh"'+(enOn?' hidden':'')+'>'+zh+'</small></span>';b.innerHTML=icon+txt}
 function refreshEntry(){tool(entry,'outfit','Wardrobe','装扮');tool(pet,'pet','My Pets','我的宠物')}
 let kind='angel',renderEpoch=0;
 function equalHeight(epoch){if(kind!=='angel'||epoch!==renderEpoch||!dlg.open)return;const boxes=[...grid.querySelectorAll('.goldy-portrait')];if(!boxes.length)return;const imgs=boxes.map(b=>b.querySelector('img'));if(imgs.some(i=>!i.naturalWidth||!i.naturalHeight))return;const H=Math.min(...boxes.map((b,i)=>Math.min(b.clientHeight,b.clientWidth*imgs[i].naturalHeight/imgs[i].naturalWidth)));for(const im of imgs){im.style.setProperty('height',H+'px');im.style.setProperty('width','auto')}}
 function render(){const epoch=++renderEpoch,l=labels[lang()],s=C.read();title.textContent=l[kind];x.setAttribute('aria-label',l.close);grid.replaceChildren();
  const items=kind==='angel'?C.catalog.filter(c=>ACTORS.includes(c.id)):kind==='pet'?C.catalog.filter(c=>c.kind==='pet'&&c.id!=='magic_egg'):OUTFITS.map(id=>({id,name:l[id]}));
  for(const item of items){const id=item.id,b=document.createElement('button'),im=document.createElement('img'),box=document.createElement('div'),caption=document.createElement('span');b.type='button';b.className='goldy-cal-choice';b.dataset.choice=id;box.className='goldy-portrait';box.dataset.kind=kind;const sel=kind==='outfit'?id===selected(s.slots[0]===JACK?JACK:CAL):kind==='pet'?s.slots.includes(id):s.slots[0]===id;b.setAttribute('aria-pressed',String(sel));caption.textContent=l[id]||item.name;im.alt=caption.textContent;const hasPortrait=kind!=='outfit'||Boolean(sprites[id+'-thumb']);if(hasPortrait){box.append(im);b.append(box)}else{b.classList.add('goldy-cal-choice-text')}b.append(caption);grid.append(b);
   if(kind==='outfit'){if(hasPortrait)void pathAsync('thumb',id).then(url=>{if(url&&im.isConnected)im.src=url});b.dataset.outfit=id}else if(kind==='angel'){im.onload=()=>equalHeight(epoch);void pathAsync('portrait',selected(id),id).then(url=>{if(url&&im.isConnected)im.src=url})}else{C.setImage(im,id)}
   b.onclick=()=>{const state=C.read();if(kind==='outfit'){setSelected(state.slots[0]===JACK?JACK:CAL,id)}else if(kind==='angel'){state.slots[0]=id}else{const i=state.slots.indexOf(id);if(i>=0){state.slots=state.slots.filter(x=>x!==id)}else{const baby=state.slots.find(k=>C.catalog.find(t=>t.id===k)?.kind==='baby')||'jack_angel';state.slots=[baby,id]}}C.save(state);render()};
  }requestAnimationFrame(()=>equalHeight(epoch));
 }
 function open(k,e){e?.preventDefault();e?.stopImmediatePropagation();kind=k;if(!dlg.open)dlg.showModal();render()}
 angel.addEventListener('click',e=>open('angel',e),true);entry.addEventListener('click',e=>open('outfit',e),true);pet.addEventListener('click',e=>open('pet',e),true);
 dlg.addEventListener('click',e=>{if(e.target===dlg){const r=dlg.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dlg.close()}});
 window.addEventListener('goldy:languagechange',()=>{refreshEntry();if(dlg.open)render()});window.addEventListener('resize',()=>equalHeight(renderEpoch));refreshEntry();
}

function memoryMountChoices(host,kind,locale,rerender){
 const C=window.WMCompanions,s=C.read(),en=locale==='en',doc=host.ownerDocument;
 const names={white:['初始素装','Simple Outfit'],gold:['金羽蓝晶','Golden Feathers'],new:['金边圣袍','Golden Robe'],cal_angel:['卡乐天使','Cal Angel'],jack_angel:['Jack','Jack'],ice_cat:['魔法小猫','Magic Cat'],phoenix:['小凤凰','Phoenix'],koala:['考拉','Koala']};
 const grid=doc.createElement('div');grid.className='goldy-cal-grid memory-angel-gallery';host.append(grid);
 const items=kind==='scene'?C.scenes.map(([id,name])=>({id,name})):kind==='dress'?OUTFITS.map(id=>({id,name:id})):C.catalog.filter(c=>c.kind===(kind==='pet'?'pet':'baby'));
 for(const item of items){const id=item.id,b=doc.createElement('button'),box=doc.createElement('div'),im=doc.createElement('img'),caption=doc.createElement('span');b.type='button';b.className='goldy-cal-choice';b.dataset.choice=id;box.className='goldy-portrait';box.dataset.kind=kind;
 const label=names[id]?.[en?1:0]||item.name;im.alt=label;caption.textContent=label;box.append(im);b.append(box,caption);grid.append(b);
 const chosen=kind==='scene'?s.scene===id:kind==='dress'?selected(s.slots[0])===id:kind==='pet'?s.slots.includes(id):s.slots[0]===id;b.setAttribute('aria-pressed',String(chosen));
 if(kind==='scene')im.src='/memory/angel-home/assets/'+C.sceneFile(id,id!=='forest-stairs');
 else if(kind==='dress'||kind==='angel-select'){const actor=kind==='dress'?s.slots[0]:id;const mode=kind==='dress'?id:selected(actor);void pathAsync(kind==='dress'?'thumb':'portrait',mode,actor).then(url=>{if(im.isConnected){if(url)im.src=url;else im.alt=label+' — '+(en?'Image unavailable':'素材暂不可用')}}).catch(()=>{im.alt=label});}
 else im.src='/memory/angel-home/assets/'+(id==='koala'?'v6438-koala-leaf.webp':'v39-'+id+'-idle.webp');
 b.onclick=()=>{const state=C.read();if(kind==='scene')state.scene=id;else if(kind==='dress')setSelected(state.slots[0]===JACK?JACK:CAL,id);else if(kind==='angel-select')state.slots[0]=id;else state.slots=state.slots.includes(id)?state.slots.filter(x=>x!==id):[state.slots[0],id];C.save(state);rerender()};}
}

window.GoldyCalDress={memoryMountChoices,memoryOutfits:OUTFITS.slice(),memorySelectOutfit(id){if(OUTFITS.includes(id)){setSelected(active(),id);window.dispatchEvent(new Event("wm-companions-change"))}},path,pathAsync,setImage,clear,installWardrobe,selected,get ready(){return pathAsync('wing1')},sideWidth:(actor=active())=>selected(actor)==='new'?NEW_SIDE_W:W,geometry:{width:W,height:H,bounds:[OX+4,28,OX+1082,1410],logicalCenter:OX+543},geometryFor:mode=>({width:W,height:H+(mode==='new'?NEW_TOP:0),bounds:[OX+4,28+(mode==='new'?NEW_TOP:0),OX+1082,1410+(mode==='new'?NEW_TOP:0)],logicalCenter:OX+543}),sideHeight:(actor=active())=>selected(actor)==='new'?NEW_SIDE_H:H,gem:(actor=active())=>{const mode=selected(actor);if(mode==='new'){const r=newBodyRect(3,1184,1448);return [OX+r.x+1072*r.w/1184,NEW_TOP+r.y+216*r.h/1448]}if(mode==='white')return [OX+982+WHITE_BODY_DX,171];const sc=1;return [OX+491+(970-491)*sc-20,448+(255-448)*sc]}};
window.addEventListener('storage',e=>{if(e.key!==KEY)return;prefs=readPrefs();window.dispatchEvent(new Event('wm-companions-change'))});
// Ensure both actors use the same outfit engine, even on pages without the v64 loader.
const C=window.WMCompanions;if(C){const prior=C.setImage.bind(C);C.setImage=function(img,id,action='idle'){if(ACTORS.includes(id))return setImage(img,action,id);if(img?.dataset.goldyCalDress==='1'){clear(img);delete img.dataset.goldyCalDress;delete img.dataset.goldyOutfit}return prior(img,id,action)}}
})();

