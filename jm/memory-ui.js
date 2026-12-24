(()=>{'use strict';
let mode='autonomous';
document.querySelectorAll('[data-memory-nav]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();window.parent.GoldyMemoryJMHost?.navigate(window,b.dataset.memoryNav)}));
const select=document.querySelector('#jm-engine');
select?.addEventListener('change',()=>{if(window.parent.GoldyMemoryJMHost?.setMode(window,select.value))mode=select.value;else select.value=mode});
})();
