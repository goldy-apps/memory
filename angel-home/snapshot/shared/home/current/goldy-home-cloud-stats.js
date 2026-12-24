
(()=>{'use strict';
const path='M24 62 C2 63 0 39 20 33 C17 16 37 10 47 21 C54 0 83 3 91 23 C108 19 119 30 117 42 C133 57 110 68 94 61 C82 72 65 68 58 64 C46 72 32 67 24 62Z';
const key='goldy.'+(window.GoldyHomeContext?.app||'english')+'.home.cloud-selection';
let selected=1;try{const n=sessionStorage.getItem(key);if(n!==null&&/^[012]$/.test(n))selected=Number(n)}catch{}
function init(){const stats=document.querySelector('#home-stage #home-view .v48-stats');if(!stats)return;const cards=[...stats.querySelectorAll(':scope > .v57-stat')];if(cards.length!==3)return;stats.classList.add('goldy-cloud-stats');
cards.forEach((card,i)=>{card.dataset.cloudSelected=String(i===selected);if(!card.querySelector('.goldy-stat-cloud')){card.insertAdjacentHTML('afterbegin','<svg class="goldy-stat-cloud" aria-hidden="true" focusable="false" viewBox="0 0 126 78" preserveAspectRatio="none"><path d="'+path+'" transform="translate(0 2)" fill="var(--ge-edge)" opacity=".12"/><path class="cloud-shape" d="'+path+'"/><path d="M12 47 Q24 28 43 31 M54 17 Q73 5 85 24" fill="none" stroke="#fff" stroke-width="2" opacity=".65" stroke-linecap="round"/></svg>')}});
}
function choose(e){if(e.type==='keydown'&&!['Enter',' '].includes(e.key))return;const card=e.target.closest?.('#home-stage #home-view .goldy-cloud-stats > .v57-stat');if(!card)return;selected=[...card.parentElement.querySelectorAll(':scope > .v57-stat')].indexOf(card);if(selected<0||selected>2)return;try{sessionStorage.setItem(key,String(selected))}catch{}init()}
window.addEventListener('click',choose,true);window.addEventListener('keydown',choose,true);
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();window.addEventListener('pageshow',init);window.addEventListener('goldy:home-summary-rendered',init);
})();
