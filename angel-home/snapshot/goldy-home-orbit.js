/* 20261215-1512 — English home only: three equal-size half-arc shortcuts and four skill shortcuts.
   Existing angel, scene, shared chrome, progress, account and lesson implementations are untouched. */
(()=>{'use strict';
const root=document.getElementById('home-stage'),home=document.getElementById('home-view'),world=root?.querySelector('.v48-world'),scroll=root?.querySelector('.v48-scroll');
if(!root||!home||!world||!scroll||document.getElementById('goldy-home-orbit'))return;
if(!window.GoldyHomeCards)return;
const style=document.createElement('style');style.id='goldy-home-orbit-style';style.textContent=
'#home-stage #home-view .go-menu{--go-edge:var(--goldy-edge,var(--v62-edge,#d9a7e9));--go-ink:var(--goldy-deep,var(--v62-deep,#8a61ac));--go-light:var(--goldy-light,var(--v62-light,#fff5fb));--go-card:linear-gradient(135deg,color-mix(in srgb,#fff 70%,transparent),color-mix(in srgb,color-mix(in srgb,var(--go-edge) 52%,#fff) 70%,transparent) 49%,color-mix(in srgb,var(--go-light) 70%,transparent) 78%,color-mix(in srgb,#fff 70%,transparent));position:absolute;left:50%;transform:translateX(-50%);color:var(--go-ink);box-sizing:border-box;z-index:15;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}'+
'#home-stage #goldy-home-orbit{top:var(--go-orbit-top,54%);width:min(94%,390px);height:clamp(66px,22cqw,94px);display:grid;grid-template-columns:28px repeat(3,minmax(0,1fr)) 28px;align-items:center;gap:clamp(3px,1.2cqw,6px);touch-action:pan-y;pointer-events:auto;isolation:isolate}'+
'#home-stage #goldy-home-orbit .go-arc{position:absolute;inset:auto 2% -7px;width:96%;height:65%;overflow:visible;pointer-events:none;z-index:-1;filter:drop-shadow(0 0 5px var(--go-edge))}'+
'#home-stage #goldy-home-orbit .go-arc path{fill:none;stroke:var(--go-edge);stroke-width:2.5;stroke-linecap:round}'+
'#home-stage #goldy-home-orbit .go-arc .go-shine{stroke:#fff9dc;stroke-width:1.1}'+



'#home-stage #goldy-home-orbit .go-card{transform:translateY(-4px)}'+
'#home-stage #goldy-home-orbit .go-card[aria-current="true"]{transform:translateY(3px);border-color:#fff4c9;box-shadow:inset 0 0 0 1px #fff3c8,inset 0 1px 3px #fff,0 0 13px #ffedb6b0,0 5px 16px color-mix(in srgb,var(--go-edge) 65%,transparent)}'+
'#home-stage #goldy-home-orbit .go-card[aria-current="true"]::after{content:"✦";position:absolute;right:5px;top:3px;color:#fff6c9;font-size:15px;text-shadow:0 0 4px #d5a747;pointer-events:none}'+
'#home-stage #goldy-home-orbit .go-arrow{width:28px;height:44px;display:grid;place-items:center;background:transparent;border:0;color:var(--go-ink);padding:0;cursor:pointer;z-index:2;touch-action:pan-y}'+
'#home-stage #goldy-home-orbit .go-arrow svg{width:26px;height:26px;border-radius:50%;padding:4px;background:var(--go-card);border:1px solid #ffefd0;box-shadow:0 0 7px color-mix(in srgb,var(--go-edge) 65%,transparent);fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}'+



'html[data-goldy-safari-chrome="english"] #home-stage #home-view .v48-stats{top:var(--go-stats-top,var(--goldy-stats-top,79.3%))!important}'+
'#home-stage #goldy-home-orbit[data-go-en] .go-label{font-size:clamp(9px,2.65cqw,12px);letter-spacing:-.15px}'+

'#home-stage .go-card:focus-visible,#home-stage .go-arrow:focus-visible{outline:2px solid var(--go-ink);outline-offset:2px}'+
'#home-stage .go-overflow{height:0;pointer-events:none;background:transparent}'+
'@media(prefers-reduced-motion:reduce){#home-stage #home-view .go-card{transition:none}}';
style.textContent+=`
#home-stage #goldy-home-orbit[data-english-orbit] .go-arrow{pointer-events:none;cursor:default}
#home-stage #goldy-home-orbit[data-english-orbit] .go-arrow svg{width:28px;height:28px;padding:0;border:0;border-radius:0;background:none;box-shadow:none;stroke:#fff9df;filter:drop-shadow(0 0 2px var(--go-ink)) drop-shadow(0 0 5px var(--go-edge));stroke-width:1.8}
#home-stage #goldy-home-orbit[data-english-orbit] .go-card{transform:translate(var(--go-drag,0px),-4px);animation:goldy-orbit-float 3.6s ease-in-out infinite;touch-action:pan-y}
#home-stage #goldy-home-orbit[data-english-orbit] .go-card[aria-current=true]{transform:translate(var(--go-drag,0px),3px);animation-delay:-1.2s}
#home-stage #goldy-home-orbit[data-english-orbit] .go-card:nth-of-type(3){animation-delay:-2.4s}
#home-stage #goldy-home-orbit[data-english-orbit][data-dragging] .go-card{transition:none}
#home-stage #goldy-home-orbit[data-english-orbit] .go-arc .go-trail{stroke:#fff9df;stroke-width:1;stroke-dasharray:12 7;opacity:.72;animation:goldy-orbit-trail 3s linear infinite}
#home-stage #goldy-home-orbit[data-english-orbit] .go-arc .go-spark{fill:#fff5ce;filter:drop-shadow(0 0 4px #fff6be);animation:goldy-orbit-spark 2.8s ease-in-out infinite}
@keyframes goldy-orbit-float{0%,100%{translate:0 0}50%{translate:0 -4px}}
@keyframes goldy-orbit-trail{to{stroke-dashoffset:-38}}
@keyframes goldy-orbit-spark{0%,100%{opacity:.55}50%{opacity:1}}
@media(prefers-reduced-motion:reduce){#home-stage #goldy-home-orbit[data-english-orbit] .go-card,#home-stage #goldy-home-orbit[data-english-orbit] .go-arc *{animation:none}}
`;
style.textContent+='#home-stage #goldy-home-skills{top:var(--go-skill-top,79%)}';document.head.append(style);
const shared=window.GoldyHomeContext?.app;const config=shared?(window.parent.GoldySharedHomeMenu||window.parent.GoldyMemoryHomeMenu):null;if(shared&&(!config||!Array.isArray(config.rows)||config.rows.length<3))throw Error('Shared home menu unavailable');
const paths={match:'<rect x="3" y="4" width="7" height="9" rx="2"/><rect x="14" y="11" width="7" height="9" rx="2"/><path d="m11 16 3-3m-1-9 2-2m4 5 3-2"/>',classroom:'<path d="M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-1-7-2-10 1v15"/><path d="m15 8 2-2m1 5 2-2"/>',practice:'<rect x="4" y="4" width="16" height="18" rx="2"/><path d="M9 3h6v4H9zM8 12l2 2 4-4m-6 8h8"/>',listening:'<path d="M3 14v-3a9 9 0 0 1 18 0v3"/><rect x="3" y="12" width="4" height="8" rx="2"/><rect x="17" y="12" width="4" height="8" rx="2"/>',speaking:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8"/>',reading:'<path d="M12 5C8 2 4 3 2 4v15c4-2 7-1 10 1 3-2 6-3 10-1V4c-4-1-7-2-10 1v15"/>',writing:'<path d="m4 16-1 5 5-1L21 7l-4-4zM14 6l4 4M13 21h9"/>',prev:'<path d="m15 5-7 7 7 7"/>',next:'<path d="m9 5 7 7-7 7"/>'};
const svg=k=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+(config?.icons?.[k]||paths[k]||paths.practice)+'</svg>';
const skills=shared?[]:[['listening','听力','Listening','listening.html'],['speaking','口语','Speaking','speaking.html'],['reading','阅读','Reading','reading.html'],['writing','写作','Writing','writing.html']];
let shortcuts=shared?(config.lowerRows||config.rows):[['classroom','魔法课堂','Magic Class','sentence-game.html'],['match','魔法配对','Magic Match','word-match.html'],['practice','练习','Practice',''],['exam','考试','Exam','assessment.html'],...skills];
paths.exam='<path d="M7 3h10l4 4v14H3V3h4zM17 3v5h4M7 11h10M7 15h6M7 19l2-2 2 2 4-4"/>';
const modes=shared?config.rows:[skills[0],['match','魔法配对','Magic Match','word-match.html'],['classroom','魔法课堂','Magic Class','sentence-game.html'],['practice','练习','Practice',''],...skills.slice(1)];
const fiveOrbit=modes.length>=5;
const orbit=document.createElement('section');orbit.id='goldy-home-orbit';orbit.className='go-menu';orbit.setAttribute('aria-label','学习菜单');
orbit.innerHTML='<svg class="go-arc" viewBox="0 0 320 60" preserveAspectRatio="none" aria-hidden="true"><path d="M4 10 Q 160 105 316 10"/><path class="go-shine" d="M4 10 Q 160 105 316 10"/></svg>';
const lower=document.createElement('section');lower.id='goldy-home-skills';lower.className='go-menu goldy-home-skill-cards';lower.setAttribute('aria-label','听说读写');
const extra=document.createElement('div');extra.className='go-overflow';extra.setAttribute('aria-hidden','true');world.after(extra);
home.append(orbit,lower);{orbit.dataset.englishOrbit='1';orbit.querySelector('.go-arc').innerHTML='<path class="go-light-ribbon" d="M8 8 Q160 90 312 8"/><path class="go-shine" d="M8 14 Q160 96 312 14"/><path class="go-light-ribbon" d="M36 18 Q65 42 101 35 M219 35 Q255 42 284 18"/><path class="go-light-arrow" d="M56 17 L43 21 L51 34 M68 22 L55 27 L63 39 M264 17 L277 21 L269 34 M252 22 L265 27 L257 39"/><path class="go-light-ribbon" d="M104 39 Q160 59 216 39"/><circle class="go-spark" cx="160" cy="49" r="2.4"/>';}
if(fiveOrbit){orbit.dataset.fiveOrbit='1';orbit.querySelector('.go-arc').innerHTML='<path class="go-light-ribbon" d="M0 7 Q160 81 320 7"/><path class="go-shine" d="M0 13 Q160 87 320 13"/><path class="go-light-arrow" d="M55 24 L43 25 L51 34 M67 29 L55 30 L63 39 M265 24 L277 25 L269 34 M253 29 L265 30 L257 39"/><circle class="go-spark" cx="160" cy="47" r="2.4"/>';}
const isEn=()=>{try{return localStorage.getItem(window.GoldyHomeContext?.languageKey||'goldy.english.interface-language')==='en'}catch{return false}};
function practiceHref(){
 let prior={};try{prior=JSON.parse(localStorage.getItem('goldy-last-selection-v1-classroom')||'{}')||{}}catch{}
 const n=Number(prior.level)||Number(window.WMClassGroups?.currentLevel?.())||1,part=Number(prior.nounPart)||0;
 if(n===1002)return 'course-guide.html?level=1002#a1-assessment';
 if(n===6&&part&&window.WMNounCourseNav?.trainingHref)return WMNounCourseNav.trainingHref('assessment',n,part);
 const p=new URLSearchParams({level:String(n)});if(prior.legacyNouns==='1'||(n===6&&!part))p.set('legacyNouns','1');
 return 'sentence-game.html?'+p.toString()+'#a1-assessment';
}
function classroomHref(){try{const p=JSON.parse(localStorage.getItem('goldy-last-selection-v1-classroom')||'{}');if(Number(p?.level)===1002)return 'course-guide.html?level=1002'}catch{}return 'sentence-game.html'}
function href(row){if(shared)return '#';return row[0]==='practice'?practiceHref():row[0]==='classroom'?classroomHref():row[3]}
const selectionKey=shared?'goldy.'+shared+'.orbit.selection':'goldy-home-orbit-selection-v1';let index=shared?Math.max(0,modes.findIndex(r=>r[0]===config.activeGroup)):2;try{const saved=sessionStorage.getItem(selectionKey);const n=modes.findIndex(r=>r[0]===saved);if(n>=0&&!shared)index=n}catch{}
const track=document.createElement('div');track.className='go-track';track.setAttribute('aria-label','Swipe horizontally');orbit.append(track);
const cards=Array.from({length:modes.length*3},(_,i)=>{const a=window.GoldyHomeCards.create('a');a.draggable=false;const slot=document.createElement('div');slot.className='go-slot';slot.append(a);track.append(slot);return a});
const memory=shared==='memory',editKey='goldy.memory.angel-shortcuts.v1';
let hiddenCards={},orderedCards={};const orderKey='goldy.memory.angel-shortcuts.order.v1';if(memory){try{const v=JSON.parse(localStorage.getItem(editKey)||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))hiddenCards=v}catch{}try{const v=JSON.parse(localStorage.getItem(orderKey)||'{}');if(v&&typeof v==='object'&&!Array.isArray(v))orderedCards=v}catch{}}
function ordered(rows,ids){const byId=new Map(rows.map(r=>[r[0],r]));const out=[];for(const id of Array.isArray(ids)?ids:[]){if(byId.has(id)){out.push(byId.get(id));byId.delete(id)}}return out.concat([...byId.values()])}
function saveOrder(ids){const next={...orderedCards,[groupKey()]:ids};try{localStorage.setItem(orderKey,JSON.stringify(next))}catch{return false}orderedCards=next;return true}
function moveShortcut(id,target){const all=ordered(config.lowerRows,orderedCards[groupKey()]).map(r=>r[0]),from=all.indexOf(id),to=all.indexOf(target);if(from<0||to<0||from===to)return false;all.splice(from,1);all.splice(to,0,id);return saveOrder(all)}

const groupKey=()=>JSON.stringify([config?.preferenceOwner||'device',config?.activeGroup||'angel']);
const hiddenFor=()=>new Set(Array.isArray(hiddenCards[groupKey()])?hiddenCards[groupKey()]:[]);
let editing=false,hold=null,drag=null,suppressUntil=0,previousGroup='',skillCards=[];
const editControls=document.createElement('div');editControls.className='memory-angel-edit-controls';editControls.hidden=true;
const done=document.createElement('button'),restore=document.createElement('button');done.type=restore.type='button';editControls.append(restore,done);if(memory)home.append(editControls);
function cancelHold(){if(hold)clearTimeout(hold.timer);hold=null}
function endEdit(){cancelHold();if(drag){drag.tile.removeAttribute('data-dragging');drag.tile.style.removeProperty('--memory-drag-x');drag=null}editing=false;suppressUntil=0;lower.removeAttribute('data-goldy-editing');editControls.hidden=true;lower.querySelectorAll('.memory-angel-minus').forEach(b=>b.hidden=true)}
function startEdit(){editing=true;lower.dataset.goldyEditing='1';editControls.hidden=false;done.textContent=isEn()?'✓ Done':'✓ 完成';restore.textContent=isEn()?'Restore cards':'恢复卡片';restore.disabled=!hiddenFor().size&&!orderedCards[groupKey()]?.length;lower.querySelectorAll('.memory-angel-minus').forEach(b=>b.hidden=false)}
done.onclick=endEdit;
function saveHidden(set){const next={...hiddenCards,[groupKey()]:[...set]};try{localStorage.setItem(editKey,JSON.stringify(next))}catch{alert(isEn()?'Unable to save shortcut settings. Please retry.':'未能保存快捷卡片设置，请重试。');return false}hiddenCards=next;return true}
restore.onclick=()=>{if(saveHidden(new Set())&&saveOrder([]))renderLower()};
function removeShortcut(id){const h=hiddenFor(),rows=config.lowerRows.filter(row=>!h.has(row[0]));if(rows.length<=1)return;h.add(id);if(!saveHidden(h))return;if(config.selectedSub===id)config.open(rows.find(row=>row[0]!==id)[0]);renderLower()}
function renderLower(){const group=groupKey(),left=group===previousGroup?lower.scrollLeft:0;if(memory&&group!==previousGroup)endEdit();previousGroup=group;shortcuts=shared?(config.lowerRows||config.rows):shortcuts;if(memory){const all=ordered(shortcuts,orderedCards[group]);shortcuts=all.filter(row=>!hiddenFor().has(row[0]));if(!shortcuts.length)shortcuts=all.slice(0,1);if(!shortcuts.some(row=>row[0]===config.selectedSub))config.open(shortcuts[0][0])}lower.replaceChildren();skillCards=shortcuts.map(row=>{const a=window.GoldyHomeCards.create('a');a.href=href(row);if(memory){const tile=document.createElement('div');tile.className='memory-angel-tile';tile.dataset.shortcutId=row[0];const minus=document.createElement('button');minus.type='button';minus.className='memory-angel-minus';minus.hidden=!editing;minus.disabled=shortcuts.length<=1;minus.setAttribute('aria-label',(isEn()?'Hide shortcut ':'隐藏快捷卡片 ')+(isEn()?row[2]:row[1]));minus.onclick=e=>{e.preventDefault();e.stopPropagation();removeShortcut(row[0])};tile.append(a,minus);lower.append(tile)}else lower.append(a);return a});shortcuts.forEach((r,i)=>setCard(skillCards[i],r,config?.selectedSub===r[0]));if(memory){lower.scrollLeft=left;if(editing)startEdit()}schedule()}
// Port of English goldy-custom-shortcut.js: 500ms hold, 9px movement cancellation,
// click suppression, outside press and Escape. Memory hides only secondary shortcuts.
if(memory){
 lower.addEventListener('pointerdown',e=>{const tile=e.target.closest('a.go-card');if(!tile||e.button!==0||!e.isPrimary)return;cancelHold();if(editing){const wrapper=tile.closest('.memory-angel-tile');if(!wrapper)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,tile:wrapper,shortcut:wrapper.dataset.shortcutId,target:null,moved:false};try{lower.setPointerCapture(e.pointerId)}catch{}return}const p={id:e.pointerId,x:e.clientX,y:e.clientY};p.timer=setTimeout(()=>{if(hold!==p)return;startEdit();suppressUntil=Date.now()+900},500);hold=p},true);
 document.addEventListener('pointermove',e=>{if(hold?.id===e.pointerId&&Math.hypot(e.clientX-hold.x,e.clientY-hold.y)>9)cancelHold();if(drag?.id!==e.pointerId)return;const delta=e.clientX-drag.x;if(!drag.moved&&Math.abs(delta)<6)return;drag.moved=true;drag.tile.dataset.dragging='1';drag.tile.style.setProperty('--memory-drag-x',delta+'px');const target=document.elementFromPoint(e.clientX,e.clientY)?.closest('.memory-angel-tile');drag.target=target&&lower.contains(target)?target.dataset.shortcutId:null;if(e.cancelable)e.preventDefault()},true);
 for(const name of ['pointerup','pointercancel'])document.addEventListener(name,e=>{if(hold?.id===e.pointerId)cancelHold();if(drag?.id!==e.pointerId)return;const d=drag;drag=null;d.tile.removeAttribute('data-dragging');d.tile.style.removeProperty('--memory-drag-x');if(name==='pointerup'&&d.moved&&d.target&&moveShortcut(d.shortcut,d.target))renderLower();if(d.moved){suppressUntil=Date.now()+500;if(e.cancelable)e.preventDefault()}},true);
 lower.addEventListener('click',e=>{if(e.target.closest('a.go-card')&&(editing||Date.now()<suppressUntil)){e.preventDefault();e.stopImmediatePropagation()}},true);
 lower.addEventListener('contextmenu',e=>{if(e.target.closest('a.go-card')){e.preventDefault();cancelHold();startEdit();suppressUntil=Date.now()+450}},true);
 lower.addEventListener('keydown',e=>{if(e.target.closest('a.go-card')&&(e.key==='ContextMenu'||e.key==='F10'&&e.shiftKey)){e.preventDefault();startEdit()}else if(editing&&e.target.closest('a.go-card')&&['ArrowLeft','ArrowRight'].includes(e.key)){const tile=e.target.closest('.memory-angel-tile'),other=e.key==='ArrowLeft'?tile.previousElementSibling:tile.nextElementSibling;if(other&&moveShortcut(tile.dataset.shortcutId,other.dataset.shortcutId)){e.preventDefault();const id=tile.dataset.shortcutId;renderLower();[...lower.children].find(x=>x.dataset.shortcutId===id)?.querySelector('a')?.focus()}}});
 document.addEventListener('pointerdown',e=>{if(editing&&!lower.contains(e.target)&&!editControls.contains(e.target))endEdit()},true);
 document.addEventListener('keydown',e=>{if(editing&&e.key==='Escape'){e.preventDefault();endEdit()}},true);
 addEventListener('blur',endEdit);
}
window.addEventListener('goldy:memory-menu',()=>{if(memory){const n=modes.findIndex(row=>row[0]===config.activeGroup);if(n>=0){mark(modes.length+n);scrollToCard(active,false)}}renderLower()});
lower.addEventListener('click',e=>{const a=e.target.closest('a.go-card');const row=shortcuts[skillCards.indexOf(a)];if(!row)return;if(shared){e.preventDefault();config.open(row[0]);renderLower();}else a.href=href(row)},true);
function setCard(a,row,selected){window.GoldyHomeCards.set(a,{id:row[0],label:isEn()?row[2]:row[1],icon:config?.icons?.[row[0]]||paths[row[0]]||paths.practice,href:href(row),selected})}
let active=modes.length+index,settleTimer=0,scrollFrame=0,initialized=false;
const pos=i=>{const slot=cards[i]?.parentElement;return slot?slot.offsetLeft+(slot.offsetWidth-track.clientWidth)/2:0};
function mark(i){active=i;index=i%modes.length;cards.forEach((a,n)=>{if(n===i)a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');if(n===i-1)a.dataset.orbitSide='left';else if(n===i+1)a.dataset.orbitSide='right';else if(fiveOrbit&&n===i-2)a.dataset.orbitSide='far-left';else if(fiveOrbit&&n===i+2)a.dataset.orbitSide='far-right';else delete a.dataset.orbitSide;a.tabIndex=n===i?0:-1});try{sessionStorage.setItem(selectionKey,modes[index][0])}catch{}}
function scrollToCard(i,smooth){if(!track||!cards[i])return;track.scrollTo({left:pos(i),behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'})}
function render(){const en=isEn();orbit.toggleAttribute('data-go-en',en);lower.toggleAttribute('data-go-en',en);orbit.setAttribute('aria-label',en?'Shortcuts, swipe left or right':'功能菜单，左右滑动选择');lower.setAttribute('aria-label',en?'Shortcuts':'快捷入口');cards.forEach((a,i)=>setCard(a,modes[i%modes.length],i===active));mark(active);renderLower()}
function move(delta){scrollToCard(active+delta,true)}
{
 let dragStart=null,lastScroll=0,lastWidth=0,touchDrag=null,ignoreClickUntil=0;
 function sync(){scrollFrame=0;if(!initialized||!track.clientWidth)return;let nearest=active,dist=Infinity;for(let i=0;i<cards.length;i++){const d=Math.abs(pos(i)-track.scrollLeft);if(d<dist){dist=d;nearest=i}}if(nearest!==active)mark(nearest)}
 function settle(){if(!initialized||touchDrag?.horizontal||dragStart?.moved)return;sync();if(active<modes.length||active>=2*modes.length){mark(modes.length+index);scrollToCard(active,false)}}
 track.addEventListener('scroll',()=>{lastScroll=Date.now();if(!scrollFrame)scrollFrame=requestAnimationFrame(sync);clearTimeout(settleTimer);settleTimer=setTimeout(settle,150)},{passive:true});
 track.addEventListener('scrollend',()=>{clearTimeout(settleTimer);settle()});
 track.addEventListener('click',e=>{const a=e.target.closest('.go-card');if(!a)return;const i=cards.indexOf(a);if(Date.now()<ignoreClickUntil||Date.now()-lastScroll<180){e.preventDefault();e.stopPropagation();return}if(i!==active){e.preventDefault();if(shared){config.open(modes[i%modes.length][0]);renderLower();}scrollToCard(i,true)}else if(shared){e.preventDefault();config.open(modes[index][0]);renderLower();}else a.href=href(modes[index])},true);
 // iOS: explicit horizontal touch gesture, independent of the page's vertical scroll.
 // Keep the starting selection fixed for the entire gesture; no card tap is necessary.
 track.addEventListener('touchstart',e=>{if(e.touches.length!==1)return;const t=e.touches[0];clearTimeout(settleTimer);touchDrag={id:t.identifier,x:t.clientX,y:t.clientY,left:track.scrollLeft,start:active,horizontal:false,dx:0};},{passive:true});
 track.addEventListener('touchmove',e=>{const g=touchDrag;if(!g)return;if(e.touches.length!==1){finishTouch(e,true);return}const t=Array.from(e.touches).find(t=>t.identifier===g.id);if(!t)return;const dx=t.clientX-g.x,dy=t.clientY-g.y;if(!g.horizontal){if(Math.abs(dy)>9&&Math.abs(dy)>Math.abs(dx)){touchDrag=null;return}if(Math.abs(dx)<7||Math.abs(dx)<=Math.abs(dy))return;g.horizontal=true;track.style.scrollSnapType='none';track.style.scrollBehavior='auto';clearTimeout(settleTimer)}if(e.cancelable)e.preventDefault();g.dx=dx;track.scrollLeft=g.left-dx;},{passive:false});
 function finishTouch(e,cancelled=false){const g=touchDrag;if(!g)return;const t=Array.from(e.changedTouches||[]).find(t=>t.identifier===g.id);if(!cancelled&&!t)return;touchDrag=null;if(!g.horizontal)return;if(e.cancelable)e.preventDefault();ignoreClickUntil=Date.now()+500;lastScroll=Date.now();clearTimeout(settleTimer);const step=Math.max(1,Math.abs(pos(g.start+1)-pos(g.start)));const dx=cancelled?0:(t?t.clientX-g.x:g.dx);const count=Math.abs(dx)>=20?Math.max(1,Math.round(Math.abs(dx)/step)):0;const target=Math.max(1,Math.min(cards.length-2,g.start+(dx<0?count:-count)));track.style.removeProperty('scroll-snap-type');track.style.removeProperty('scroll-behavior');mark(target);scrollToCard(target,true);}
 track.addEventListener('touchend',e=>finishTouch(e),{passive:false});
 track.addEventListener('touchcancel',e=>finishTouch(e,true),{passive:false});
 // Desktop mouse dragging remains available.
 track.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse'&&e.button===0)dragStart={id:e.pointerId,x:e.clientX,left:track.scrollLeft,moved:false}});
 track.addEventListener('pointermove',e=>{if(!dragStart||e.pointerId!==dragStart.id)return;const dx=e.clientX-dragStart.x;if(!dragStart.moved&&Math.abs(dx)>6){dragStart.moved=true;track.setPointerCapture(e.pointerId);track.style.scrollSnapType='none'}if(dragStart.moved){track.scrollLeft=dragStart.left-dx;e.preventDefault()}});
 function finish(e){if(!dragStart||e.pointerId!==dragStart.id)return;const moved=dragStart.moved;dragStart=null;if(moved){track.style.removeProperty('scroll-snap-type');sync();scrollToCard(active,true);lastScroll=Date.now()}}
 track.addEventListener('pointerup',finish);track.addEventListener('pointercancel',finish);track.addEventListener('lostpointercapture',finish);
 const trackObserver=new ResizeObserver(()=>{if(track.clientWidth&&track.clientWidth!==lastWidth){lastWidth=track.clientWidth;initialized=true;scrollToCard(active,false)}});trackObserver.observe(track);
 requestAnimationFrame(()=>{if(track.clientWidth){lastWidth=track.clientWidth;initialized=true;scrollToCard(active,false)}});
}
orbit.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();move(e.key==='ArrowLeft'?-1:1)}});
let pending=0,tracked=null;const ro=new ResizeObserver(schedule);ro.observe(home);ro.observe(orbit);ro.observe(lower);{const tools=home.querySelector('.side-tools'),stat=home.querySelector('.v48-stats');if(tools)ro.observe(tools);if(stat)ro.observe(stat);}
const px=(node,k,v)=>{const value=Math.round(v)+'px';if(node.style.getPropertyValue(k)!==value)node.style.setProperty(k,value)};

/* 20261215-2122: visible sprite geometry; cache the small alpha scan per image source. */
const eggSpriteCache=new WeakMap();
function eggSpritePixels(img){
 if(!img?.naturalWidth||!img.naturalHeight)return null;
 const key=img.currentSrc||img.src,old=eggSpriteCache.get(img);
 if(old?.key===key)return old.value;
 let value=null;
 try{
  const k=Math.min(1,256/Math.max(img.naturalWidth,img.naturalHeight)),w=Math.max(1,Math.round(img.naturalWidth*k)),h=Math.max(1,Math.round(img.naturalHeight*k));
  const c=document.createElement('canvas');c.width=w;c.height=h;
  const cx=c.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0,w,h);
  const data=cx.getImageData(0,0,w,h).data;
  let l=w,r=-1,t=h,b=-1;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(data[(y*w+x)*4+3]>96){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y);}
  if(r>=l&&b>=t){
   const band=Math.max(t,Math.round(b-(b-t)*.10));let fl=w,fr=-1;
   for(let y=band;y<=b;y++)for(let x=l;x<=r;x++)if(data[(y*w+x)*4+3]>96){fl=Math.min(fl,x);fr=Math.max(fr,x);}
   value={left:l/w,right:(r+1)/w,top:t/h,bottom:(b+1)/h,footRight:fr>=fl?(fr+1)/w:(r+1)/w,ankle:band/h};
  }
 }catch{}
 eggSpriteCache.set(img,{key,value});return value;
}
function eggImageBox(img){
 const r=img.getBoundingClientRect(),nw=img.naturalWidth,nh=img.naturalHeight;
 if(!r.width||!r.height||!nw||!nh)return null;
 const fit=getComputedStyle(img).objectFit;
 const k=fit==='cover'?Math.max(r.width/nw,r.height/nh):Math.min(r.width/nw,r.height/nh);
 const w=fit==='fill'?r.width:nw*k,h=fit==='fill'?r.height:nh*k;
 return {left:r.left+(r.width-w)/2,top:r.top+(r.height-h)/2,width:w,height:h};
}
function placeHomeEgg(home,img,hr,foot){
 const egg=home.querySelector('#home-companions .slot-1[data-character="magic_egg"]'),ep=egg?.offsetParent;
 const ei=egg?.querySelector('img');
 if(!egg||!ep||!egg.offsetHeight||!egg.offsetWidth)return;
 const parent=ep.getBoundingClientRect(),er=egg.getBoundingClientRect();
 const ab=eggImageBox(img),ap=eggSpritePixels(img),eb=ei&&eggImageBox(ei),ev=ei&&eggSpritePixels(ei);
 // Put the egg to the right of the ankle, measured from the visible foot edge.
 // Its vertical center sits on the ankle rather than on the A1 panel.
 const ankleY=ab&&ap?ab.top+ab.height*(ap.ankle+ap.bottom)/2:hr.top+foot-(ab?.height||hr.height*.55)*.045;
 const footRight=ab&&ap?ab.left+ab.width*ap.footRight:hr.left+hr.width*.53;
 const el=eb?eb.left-er.left+eb.width*(ev?.left??.12):egg.offsetWidth*.12;
 const et=eb?eb.top-er.top+eb.height*(ev?.top??.10):egg.offsetHeight*.10;
 const ew=eb?eb.width*((ev?.right??.88)-(ev?.left??.12)):egg.offsetWidth*.76;
 const eh=eb?eb.height*((ev?.bottom??.90)-(ev?.top??.10)):egg.offsetHeight*.80;
 const visualLeft=Math.min(footRight+50,hr.right-8-ew);
 const left=visualLeft-el-parent.left-ep.clientLeft+ep.scrollLeft;
 const top=ankleY-eh/2-et-parent.top-ep.clientTop+ep.scrollTop;
 px(egg,'--goldy-egg-left',left);px(egg,'--goldy-egg-top',top);
 if(!egg.hasAttribute('data-goldy-egg-aligned'))egg.setAttribute('data-goldy-egg-aligned','');
}

function align(){pending=0;if(home.hidden){extra.style.height='0px';return}const img=home.querySelector('#home-companions>.slot-0 img'),hr=home.getBoundingClientRect();if(!hr.height)return;
 let foot=hr.height*.78,center=hr.height*.55,statsShift=30;
 if(img&&img.clientHeight&&img.clientWidth){if(img!==tracked){if(tracked)ro.unobserve(tracked);tracked=img;ro.observe(img)}const ip=img.offsetParent,ir=ip?.getBoundingClientRect(),top=(ir?ir.top+ip.clientTop-ip.scrollTop+img.offsetTop:img.getBoundingClientRect().top)-hr.top;const g=window.GoldyCalDress?.geometryFor?.(img.dataset.goldyOutfit);const h=g?.height||1520;const bounds=g?.bounds||[0,28,0,1410];const halo=top+img.clientHeight*bounds[1]/h;foot=top+img.clientHeight*bounds[3]/h;center=halo+(foot-halo)*.57;const header=root.querySelector('#goldy-onboarding .goldy-header-languages');if(header?.getBoundingClientRect().height){const headerBottom=header.getBoundingClientRect().bottom;statsShift=halo-(headerBottom-hr.top-(scroll?.scrollTop||0)+18);}}
 if(img&&img.clientHeight)placeHomeEgg(home,img,hr,foot);
 const orbitTop=Math.max(0,center-orbit.offsetHeight/2),firstTop=Math.max(foot+8,orbitTop+orbit.offsetHeight+12);
 const stat=home.querySelector('.v48-stats'),base=parseFloat(root.style.getPropertyValue('--goldy-stats-top'))||hr.height*.793;
 // 20261215-1910: use the visible foot as the accessory row anchor, not the A1 panel.
 // The 44px hit box contains a 36px capsule inset by 4px vertically.
 const homeTools=document.body.dataset.goldyEnglishSurface==='home'?home.querySelector('.side-tools'):null;
 const toolParent=homeTools?.offsetParent;
 const compactTools=!!(homeTools&&toolParent);
 const toolTop=firstTop; // visible capsule begins at least 12px below the feet
 const statsTop=compactTools?toolTop+homeTools.offsetHeight+4:Math.max(0,Math.max(firstTop,foot+8)-statsShift);
 const statsNudge=compactTools?0:5; // 8px visible capsule-to-panel clearance
 const ab=memory&&img?eggImageBox(img):null,ap=memory&&img?eggSpritePixels(img):null;
 const ankle=ab&&ap?ab.top-hr.top+ab.height*(ap.ankle+ap.bottom)/2:foot-(img?.clientHeight||hr.height*.55)*.045;
 const skillTop=memory?Math.max(orbitTop+orbit.offsetHeight+12,ankle-lower.offsetHeight/2):shared?firstTop:statsTop+(stat?.offsetHeight||0)+59/2+10-20;
 if(memory)px(home,'--memory-edit-top',Math.max(orbitTop+orbit.offsetHeight+2,skillTop-32));
 px(home,'--go-orbit-top',orbitTop);px(home,'--go-skill-top',skillTop);px(home,'--go-stats-top',statsTop+statsNudge);
 if(compactTools){
   const pr=toolParent.getBoundingClientRect();
   const top=hr.top+toolTop-pr.top-toolParent.clientTop+toolParent.scrollTop;
   px(homeTools,'--goldy-head-tools-top',Math.max(0,top));
 }
 const end=skillTop+lower.offsetHeight+12;const extend=Math.max(0,Math.ceil(end-hr.height));if(extra.style.height!==extend+'px')extra.style.height=extend+'px';if(memory)window.dispatchEvent(new Event('goldy:memory-menu-geometry'));
}
function schedule(){if(!pending)pending=requestAnimationFrame(align)}
new MutationObserver(schedule).observe(home,{attributes:true,attributeFilter:['hidden']});
const companion=home.querySelector('#home-companions');if(companion)companion.addEventListener('load',schedule,true);
if(companion)new MutationObserver(schedule).observe(companion,{childList:true,subtree:true,attributes:true,attributeFilter:['data-goldy-outfit','data-character']});
new MutationObserver(schedule).observe(root,{attributes:true,attributeFilter:['style']});
for(const e of ['resize','pageshow','load','wm-companions-change'])window.addEventListener(e,schedule);
for(const e of ['goldy:languagechange','storage'])window.addEventListener(e,()=>{render();schedule()});
render();schedule();
})();