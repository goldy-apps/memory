'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const html=fs.readFileSync(path.join(__dirname,'index.html'),'utf8'),css=fs.readFileSync(path.join(__dirname,'memory-comprehensive.css'),'utf8');
test('approved lower Guide and Install directly invoke existing GoldyOnboarding wizard, no duplicate local step list',()=>{
 assert.doesNotMatch(html,/function memoryInstallGuide|打开完整使用指引|memory-install-guide/);assert.doesNotMatch(css,/memory-install-guide/);
 const start=html.indexOf('function openMemoryCommonGuide()'),end=html.indexOf('function renderAccountLocal',start);let calls=0;const ctx={window:{GoldyOnboarding:{openGuide:()=>calls++}}};vm.runInNewContext(html.slice(start,end)+';openMemoryCommonGuide();openMemoryCommonGuide();',ctx);assert.equal(calls,2);
 assert.match(html,/open\(id\)\{if\(activeAngel==='settings'&&\(id==='guide'\|\|id==='install'\)\)\{openMemoryCommonGuide\(\);return\}/);
 assert.match(html,/if\(manualGuide\)openMemoryCommonGuide\(\)/);
});
test('share preserves native app share and copy, adds canonical install action with no self-made walkthrough',()=>{
 const s=html.slice(html.indexOf('function renderShareLocal('),html.indexOf('function readFullscreenEvidence('));assert.match(s,/navigator\.share/);assert.match(s,/navigator\.clipboard\.writeText/);assert.match(s,/profile\?\.getShareUrl\?\.\(\)/);assert.match(s,/L\('添加到主屏幕','Add to Home Screen'\),openMemoryCommonGuide/);
});
test('canonical wizard source not modified, manual guide does not touch automatic eligibility or account/data',()=>{
 const s=html.slice(html.indexOf('function openMemoryCommonGuide()'),html.indexOf('function renderAccountLocal('));assert.doesNotMatch(s,/localStorage|sessionStorage|indexedDB|fetch|claimAutomatic|\baccount\b|\buid\b|\bregister\b/);

});

test('current Memory brand labels retained, oauth consent changes label only, manifests retain installation identity',()=>{assert.match(html,/<title>Goldy AI Memory<\/title><meta property="og:title" content="Goldy AI Memory">/);const zh=JSON.parse(fs.readFileSync(path.join(__dirname,'manifest-zh.webmanifest'),'utf8')),en=JSON.parse(fs.readFileSync(path.join(__dirname,'manifest.webmanifest'),'utf8'));assert.equal(zh.name,'AI记忆');assert.equal(en.name,'Goldy AI Memory');for(const m of [zh,en])assert(m.id==='./'&&m.start_url==='./'&&m.scope==='./'&&m.display==='standalone');const oauth=fs.readFileSync(path.join(__dirname,'oauth-connect.js'),'utf8');assert.match(oauth,/访问您的 AI记忆便签、文档及提醒记录。授权不等于访问您的全部 Google Drive。/);});

test('manual guide has no independent crop/polish or step-one special viewport override; existing non-guide styles remain',()=>{const local=fs.readFileSync(path.join(__dirname,'goldy-header.css'),'utf8'),vp=fs.readFileSync(path.join(__dirname,'memory-viewport.css'),'utf8');assert.match(local,/#goldy-coachmark:where\(:not\(\[data-stage="guide"\]\)\)/);assert.doesNotMatch(vp,/\[data-stage="guide"\]\[data-step="1"\]/);assert(html.includes('goldy-header.css?v=20261225-1328'));assert(html.includes('memory-viewport.css?v=20261225-1328'));});

test('exact coordinated registry revision and both immutable install manifest URLs are versioned and precached',()=>{const sw=fs.readFileSync(path.join(__dirname,'launch-sw.js'),'utf8');for(const url of ['goldy-brand-registry.js?v=20261225-1328','manifest.webmanifest?v=20261225-1328','manifest-zh.webmanifest?v=20261225-1328']){assert(html.includes(url));assert(sw.includes(url))}});

test('direct approved master header URL and WWW opt-in replace local fork in entry and SW',()=>{const sw=fs.readFileSync(path.join(__dirname,'launch-sw.js'),'utf8'),url='/english/shared/chrome/current/goldy-header.js?goldy-rev=20261225-1328';assert(html.includes('src="'+url+'" data-website-home="1"'));assert(sw.includes('"'+url+'"'));assert.doesNotMatch(html,/src="\.\/goldy-header\.js/);assert.doesNotMatch(sw,/"goldy-header\.js\?/);});
test('Memory account heading adapter is presentation-only and limited to verified current account view',()=>{const a=html.slice(html.indexOf('function syncMemorySignedHeading()'),html.indexOf('</script>',html.indexOf('function syncMemorySignedHeading()')));assert.match(a,/panel.dataset.accountView!=='account'/);assert.match(a,/memory-account-signed/);assert.match(a,/emailVerified===true/);assert.match(a,/heading.textContent=title/);assert.doesNotMatch(a,/localStorage|indexedDB|fetch\(|signOut\(|\.uid/);});
