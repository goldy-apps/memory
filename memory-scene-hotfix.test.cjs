'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8'),hash=f=>crypto.createHash('sha256').update(fs.readFileSync(path.join(__dirname,f))).digest('hex');
const root=read('index.html'),gem=read('jm/gem.js'),gemHtml=read('jm/index.html'),gcss=read('jm/gem.css'),mcss=read('memory-comprehensive.css'),home=read('memory-home.css'),fullscreen=read('memory-fullscreen.css'),fullscreenJS=read('memory-fullscreen.js'),shared=read('angel-home/shared-home.js'),media=read('angel-home/snapshot/wm-media.js'),dress=read('angel-home/snapshot/goldy-cal-dress.js'),sw=read('launch-sw.js'),viewport=read('memory-viewport.js');
test('official English updated forest image exact SHA; stale Memory-only legacy no longer exists or referenced',()=>{
 assert.equal(hash('angel-home/assets/v39-scene-forest-stairs.webp'),'983e4c4348e10f52d011cfe51e024ca23009036351190e7ccddf742e889dd505');
 assert.equal(fs.existsSync(path.join(__dirname,'angel-home/assets/v39-scene-forest-stairs-legacy.webp')),false);
 assert.doesNotMatch(shared+media+root,/v39-scene-forest-stairs-legacy\.webp/);assert.match(shared,/new URL\(C.sceneFile\(scene\),location.origin\+'\/memory\/angel-home\/assets\/'\)/);
 assert.match(media,/"v39-scene-forest-stairs.webp":"v39-scene-forest-stairs.webp\?v=20261214-1713"/);
});
test('six scene thumbnails retain original filled square panels and forest preview uses current full-size official asset',()=>{
 assert.match(dress,/C.sceneFile\(id,id!=='forest-stairs'\)/);assert.match(mcss,/\.goldy-portrait\[data-kind=scene\] img\{width:100%;height:100%;object-fit:cover;object-position:center/);
 assert.match(root,/seedMemoryScene/);assert.match(root,/document\.documentElement\.style\.setProperty\('--memory-scene-image'/);
});
test('native PWA status metadata and actual artwork safe-area CSS are scoped to My/Gem',()=>{
 assert.match(root,/viewport-fit=cover/);assert.match(root,/apple-mobile-web-app-status-bar-style" content="black-translucent"/);
 assert.match(fullscreen,/background-image:var\(--memory-scene-image/);assert.doesNotMatch(home,/background-image:var\(--memory-scene-image/);
 assert.match(mcss,/body\[data-memory-page="home"\].*#goldy-onboarding\.goldy-header-controls/);
 assert.match(viewport,/--jm-parent-safe-top/);assert.match(gcss,/max\(env\(safe-area-inset-top,0px\),var\(--jm-parent-safe-top,0px\)\)/);assert.match(root,/dataset\.memoryGemOpen='true'/);
});
test('exact original Gem egg and cloud assets retain pre-1019 byte identity; flat SVG no longer loaded',()=>{
 assert.equal(hash('jm/assets/winged-egg-hd.webp'),'a5f0b8ebe4e404ae2936e90fbe6c7295235f6b9f5facafc7a48d4a09ee5c4578');
 assert.equal(hash('jm/assets/cloud-bg.webp'),'3ed88e95fc38553e880c936eafb297977c3583f4b352f1f4b9dffdb5ffed179a');
 assert.match(gemHtml,/class="egg-hd-img" src=".\/assets\/winged-egg-hd\.webp/);assert.match(gemHtml,/class="jm-flight-egg" src=".\/assets\/winged-egg-hd\.webp/);assert.doesNotMatch(gemHtml+sw,/winged-egg-gem-0958\.svg/);
 assert.match(gcss,/\.gem-cloud-bg\{object-fit:cover;/);assert.match(gcss,/\.egg-hd-img,.*\.jm-flight-egg\{filter:none!important;box-shadow:none!important/);
});
test('actual engine sync uses explicit mode in both languages and sets accessible composer label',()=>{
 const a=gem.indexOf('function engineLabel()'),b=gem.indexOf('function state(',a);assert(a>=0&&b>a);
 const input={placeholder:'',setAttribute(k,v){this[k]=v}},label={},q=s=>s==='[data-engine-status]'?label:null,root={querySelectorAll:()=>[]};
 const c={input,q,root,current:'chat',stateNames:{chat:'Chat'},engineMode:'autonomous',controller:null,session:{uid:'fixture'},en:false,t:(zh,en)=>c.en?en:zh,window:{parent:{GoldyMemoryJMHost:{setMode:()=>true}}}};
 vm.createContext(c);vm.runInContext(gem.slice(a,b),c);
 c.syncEngine();assert.equal(input.placeholder,'给 Gem 发消息…');assert(c.requestEngine('gemini-collab'));assert.equal(input.placeholder,'给 Gemini 发消息…');assert.equal(input['aria-label'],input.placeholder);c.en=true;c.syncEngine();assert.equal(input.placeholder,'Message Gemini…');assert(c.requestEngine('autonomous'));assert.equal(input.placeholder,'Message Gem…');
 c.window.parent.GoldyMemoryJMHost.setMode=()=>false;assert.equal(c.requestEngine('gemini-collab'),false);assert.equal(input.placeholder,'Message Gem…');
});
test('bound and unbound mode share existing canonical button nodes; no new provider mutate action',()=>{
 const section=root.slice(root.indexOf('function renderGeminiBinding('),root.indexOf('function renderMemoryThemes('));
 assert.match(section,/api.mount\(box/);assert.match(section,/linkedRow.append\(unbind\)/);assert.match(section,/if\(form.hidden\).*linkedRow.append\(retry\)/);assert.match(section,/else\{linkedRow.hidden=true;.*row.append\(retry\)/);assert.doesNotMatch(section,/api\.(bind|unbind|status)\(/);
 assert.match(mcss,/memory-gemini-binding \.memory-binding-actions\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});
test('restored conversation greeting scrolls to the top while actual new replies retain previous scroll behavior',()=>{
 assert.match(gem,/activeThread\(\)\?\.messages.forEach\([^\n]+?chat.scrollTop=0;window.GoldyGemInput/);
 assert.match(gem,/input.value=loadDraft\(session.uid\);resize\(\);chat.scrollTop=0;/);
 assert.match(gem,/chat.scrollTop=chat.scrollHeight/);
 assert.match(gcss,/\.gem-panel\{top:calc\(var\(--gem-header-bottom/);
});

test('retired forest thumbnail is removed physically and both supported resolver keys use current image',()=>{
 const comps=read('angel-home/snapshot/wm-companions.js');const a=comps.indexOf('const scenes='),b=comps.indexOf('const LEGACY_ANGEL=',a);const c={};vm.createContext(c);vm.runInContext(comps.slice(a,b)+';globalThis.resolve=sceneFile',c);
 assert.equal(c.resolve('forest-stairs',true),'v39-scene-forest-stairs.webp');assert.equal(c.resolve('forest-stairs',false),'v39-scene-forest-stairs.webp');assert.equal(c.resolve('coast-stairs',true),'v39-scene-coast-stairs-thumb.webp');
 assert.match(media,/"v39-scene-forest-stairs-thumb.webp":"v39-scene-forest-stairs.webp\?v=20261214-1713"/);
 assert.equal(fs.existsSync(path.join(__dirname,'angel-home/assets/v39-scene-forest-stairs-thumb.webp')),false);
});

test('original hold angel whole artwork replaces broken right-wing fragments; no changed egg or cloud',()=>{
 assert.equal(hash('jm/assets/angel-hold-egg-transparent.webp'),'4d205b28dcfb26df585cd5adedb30177ec059cf188a54331c64134d9387f8926');
 assert.match(gemHtml,/class="cg-layer cg-hold-original"/);
 assert.doesNotMatch(gemHtml+sw,/angel-hold-egg-(?:body|wing-l|wing-r)\.webp/);
 assert.doesNotMatch(gcss,/hold-wing-flap|hold-blink/);
 assert.match(mcss,/grid-template-columns:repeat\(2,minmax\(0,1fr\)\);gap:8px/);
 assert.match(mcss,/height:clamp\(110px,37vw,165px\)/);
 assert.match(gcss,/html:root\{background:url\("\.\/assets\/cloud-bg\.webp/);
});

test('Gem header measures border-box including inherited safe-area padding changes',()=>{assert.match(gem,/headerObserver\.observe\(topBar,\{box:'border-box'\}\)/);assert.match(gem,/MutationObserver\(measureGemHeader\)\.observe\(document\.documentElement/);assert.match(gcss,/margin-top:var\(--gem-header-bottom,120px\);padding-top:12px/);assert.match(gcss,/\.gem-avatar-layer\{top:var\(--gem-header-bottom,120px\)/);});

test('My root and body are locked, only dedicated main scrolls; hosted Gem uses one unobscured parent canvas',()=>{
 const css=fullscreen;
 assert.match(css,/html:root\[data-memory-page="home"\]:not\(\[data-memory-gem-open="true"\]\),\s*html:root\[data-memory-gem-open="true"\]\{overflow:hidden/);
 assert.match(css,/height:100%!important;min-height:0!important;overflow-x:hidden!important;overflow-y:hidden!important/);assert.match(css,/body>main\[data-memory-fullscreen-scroll\]\{[\s\S]*?overflow-x:hidden!important;overflow-y:auto!important/);
 assert.match(css,/data-memory-gem-open="true"\] body\[data-memory-page\]\[data-goldy-common-shell\]>:is\(header,main,nav\)\{\s*opacity:0!important;visibility:hidden!important;pointer-events:none!important/);
 assert.match(viewport,/setAttribute\('data-memory-parent-canvas','true'\)/);
 assert.match(gcss,/html\[data-memory-parent-canvas="true"\] \.gem-shell\{background:transparent!important\}/);
 assert.match(gcss,/html\[data-memory-parent-canvas="true"\] \.gem-cloud-bg\{visibility:hidden\}/);
 assert.match(root,/GoldyMemoryFullscreenResetScroll/);assert.match(fullscreenJS,/main\.scrollTop=0/);assert.match(fullscreenJS,/observer\.observe\(header,\{box:'border-box'\}\)/);
});

test('Gem chat viewport begins below measured header, artwork remains original and overlay has no opaque patch',()=>{assert.match(gcss,/\.gem-chat\{position:relative;min-height:0;flex:1 1 0;margin-top:var\(--gem-header-bottom,120px\);padding-top:12px/);assert.doesNotMatch(gcss,/padding-top:calc\(var\(--gem-header-bottom,120px\) \+ (?:12|6)px\)/);assert.match(gcss,/\.gem-avatar-layer\{top:var\(--gem-header-bottom,120px\)/);assert.match(gcss,/\.gem-top\{flex:none;position:absolute;inset:0 0 auto;z-index:6;pointer-events:none;background:transparent!important/)});
