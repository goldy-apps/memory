/* Shared home/game companions. V38 progress and question banks are untouched. */
(()=>{'use strict';
const KEY=window.GoldyHomeContext?.companionsKey||'wm-companions-v39',catalog=[
{id:'cal_angel',name:'Cal 卡乐天使',kind:'baby'},
{id:'jack_angel',name:'Jack 杰克天使',kind:'baby'},
{id:'phoenix',name:'Phoenix 小凤凰',kind:'pet'},
{id:'ice_cat',name:'Snow 魔法小猫',kind:'pet'},
{id:'koala',name:'Koala 考拉',kind:'pet'}];
const scenes=[['forest-stairs','Forest Steps 森林阶梯'],['coast-stairs','Ocean Steps 海边阶梯'],['city-stairs','City Steps 城市阶梯'],['forest','Forest 森林'],['coast','Ocean 海边'],['city','City 城市']];
function sceneFile(scene,thumbnail=false){
 const id=scenes.some(([key])=>key===scene)?scene:'forest-stairs';
 // The old Forest Steps thumbnail showed the retired scene. Both logical views use the verified current image.
 return 'v39-scene-'+id+(thumbnail&&id!=='forest-stairs'?'-thumb':'')+'.webp';
}
const LEGACY_ANGEL={'blond_angel':1,'brown_angel':1,'purple_angel':1,'school_girl':1,'school_boy':1};
function read(){let s={};try{s=JSON.parse(localStorage.getItem(KEY)||'{}')||{}}catch{}let raw=Array.isArray(s.slots)?s.slots.map(id=>LEGACY_ANGEL[id]?'jack_angel':id):[];const slots=[...new Set(raw)].filter(id=>catalog.some(c=>c.id===id)).slice(0,2);if(!slots.some(id=>catalog.find(c=>c.id===id).kind==='baby'))slots.unshift('jack_angel');return{scene:scenes.some(x=>x[0]===s.scene)?s.scene:'forest-stairs',slots:slots.slice(0,2)}}
function save(s){try{localStorage.setItem(KEY,JSON.stringify(s));}catch{}window.dispatchEvent(new Event('wm-companions-change'));}
const src=(id,action='idle')=>'v39-'+id+'-'+action+(action==='idle'?'.webp':'.png');
function mount(host,classes=''){if(host.id==='home-companions'&&window.GoldyCalDress){for(const img of host.querySelectorAll('img[data-goldy-cal-dress="1"]'))window.GoldyCalDress.clear(img)}host.replaceChildren();read().slots.forEach((id,i)=>{const n=document.createElement('div');n.className='wm-companion '+classes+' slot-'+i;n.dataset.character=id;const img=document.createElement('img');if(host.id==='home-companions'&&(id==='cal_angel'||id==='jack_angel')&&window.GoldyCalDress){window.GoldyCalDress.setImage(img,'idle',id)}else setImage(img,id);img.alt=catalog.find(c=>c.id===id).name;img.draggable=false;n.append(img);host.append(n);});host.dataset.count=read().slots.length;}
function setImage(img,id,action='idle'){if(id==='koala'){img.src='/memory/angel-home/assets/v6438-koala-leaf.webp?v=64.38';return;}window.WMGameMedia.image(img,src(id,action));}
let timer=0,epoch=0;
function reward(bonus){const host=document.querySelector('.game-companions');if(!host)return;const token=++epoch;clearTimeout(timer);const nodes=[...host.children];nodes.forEach(n=>{n.getAnimations?.().forEach(a=>a.cancel());const id=n.dataset.character,pet=catalog.find(c=>c.id===id)?.kind==='pet';setImage(n.firstElementChild,id,pet?'idle':bonus===3?'cheer_fist':'thumbs_up');if(bonus===10&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&n.animate){const stage=host.parentElement,w=stage.clientWidth,h=stage.clientHeight;const x=n.offsetLeft+n.offsetWidth/2,y=n.offsetTop+n.offsetHeight/2;const point=(px,py,scale=1)=>({transform:`translate(${w*px-x}px,${h*py-y}px) scale(${scale})`});n.animate([{transform:'translate(0,0) scale(1)'},{...point(.3,.59,1.05),offset:.22},{...point(.7,.37,1.1),offset:.45},{...point(.7,.6,1.05),offset:.65},{...point(.42,.68),offset:.8},{transform:'translate(0,0) scale(1)'}],{duration:2800,easing:'ease-in-out'});}else if(n.animate){n.animate([{transform:'translateY(0)'},{transform:'translateY(-10px) rotate(-3deg)',offset:.4},{transform:'translateY(0)'}],{duration:650});}});timer=setTimeout(()=>{if(epoch===token)nodes.forEach(n=>setImage(n.firstElementChild,n.dataset.character));},bonus===10?3000:2000);}
window.WMCompanions={read,save,catalog,scenes,sceneFile,src,setImage,mount,reward};
function boot(){const stage=document.querySelector('.match-stage');if(stage){const host=document.createElement('div');host.className='game-companions';stage.append(host);mount(host);setTimeout(()=>{if(stage.style.getPropertyValue('--v41-match-background'))return;window.WMGameMedia.load('wm-match-forest.png').then(url=>{if(!stage.style.getPropertyValue('--v41-match-background'))stage.style.backgroundImage=`url('${url}')`;}).catch(()=>{});},0);window.addEventListener('wm-companions-change',()=>mount(host));window.addEventListener('storage',e=>{if(e.key===KEY)mount(host);});}}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();

