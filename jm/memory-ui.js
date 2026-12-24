(()=>{'use strict';
document.querySelectorAll('[data-memory-nav]').forEach(b=>b.addEventListener('click',e=>{e.preventDefault();window.parent.GoldyMemoryJMHost?.navigate(window,b.dataset.memoryNav)}));
})();
