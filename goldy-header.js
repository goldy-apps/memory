/* Goldy Apps shared header (guide-crop 20261223-0108): tight auto-height modal, no blank pages, language-choice only for non-standalone signed-out users. */
(()=>{
'use strict';
const script=document.currentScript, app=script.dataset.app, brand=script.dataset.brand, logo=script.dataset.logo, installLogo=script.dataset.installLogo||logo, theme=script.dataset.theme, key=script.dataset.languageKey||`goldy.${app}.interface-language`, confirmed=key+'.explicit-choice';
document.body.dataset.goldyHeaderTheme=theme;document.body.dataset.goldyHeaderApp=app;document.body.dataset.goldyGuideOwner='english';
const read=k=>{try{return localStorage.getItem(k)}catch{return null}},write=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const valid=v=>v==='zh'||v==='en', adapter=window.GoldyOnboardingAdapter||{};
const sharedLanguageKey='goldy.apps.interface-language.v1';
let lang=read(confirmed)==='1'&&valid(read(key))?read(key):null, step=0, menuOpen=false,pending=null,busy=false,choosing=false;
// Optional profile-page integration. Existing modal consumers retain their behavior.
const inlineProfile=['website','memory'].includes(app)&&script.dataset.inlineProfile==='1';let inlineHost=null,inlineDone=null;
const standalone=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches;
const ios=/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const strings={zh:{share:'分享与安装',copy:'复制链接',install:'添加到主屏幕',how:'安装指引',close:'关闭',first:'第一步 · 添加到主屏幕',native:'在浏览器中打开共享菜单：',more:'如未看到「添加到主屏幕」，点「查看更多」或向下滚动。选择「添加到主屏幕」，再点「添加」。',other:'打开浏览器菜单，选择「安装应用」或「添加到主屏幕」，按系统提示确认。若没有该选项，再使用支持安装的浏览器。',next:'下一步',second:'第二步 · 以后从这里进入',again:'以后点击上方的分享箭头，就可以复制链接，或再次查看添加到主屏幕的方法。',done:'知道了',copied:'链接已复制',manual:'请长按复制以下网址：',retry:'尚未确认安装，请使用浏览器菜单或稍后重试。',ready:'点击下方按钮，打开系统安装确认窗口。',error:'语言保存失败，请重试。',skip:'暂不安装，下一步'},en:{share:'Share & install',copy:'Copy link',install:'Add to Home Screen',how:'Installation guide',close:'Close',first:'Step 1 · Add to Home Screen',native:'Open the browser’s Share menu:',more:'If Add to Home Screen is hidden, tap More or scroll down. Choose Add to Home Screen, then Add.',other:'Open the browser menu, choose Install app or Add to Home Screen, and confirm. Switch browsers only if the option is unavailable.',next:'Next',second:'Step 2 · Find this again',again:'Use the share arrow above anytime to copy the link or reopen the installation guide.',done:'Got it',copied:'Link copied',manual:'Press and hold to copy this address:',retry:'Installation was not confirmed. Use the browser menu or try again later.',ready:'Tap below to open the system installation prompt.',error:'Could not save language. Try again.',skip:'Skip installation, next'}};
const t=()=>strings[lang||'en'];
const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2"/></svg>';
const gear='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m10 2-.6 3-2 .9-2.7-1.5L2.5 8l2.1 2.2v2.6L2.5 15l2.2 3.6 2.7-1.5 2 .9.6 3h4l.6-3 2-.9 2.7 1.5 2.2-3.6-2.1-2.2v-2.6L21.5 8l-2.2-3.6-2.7 1.5-2-.9L14 2Z"/></svg>';
const el=(tag,id)=>{const x=document.createElement(tag);if(id)x.id=id;return x},btn=(id,label,fn)=>{const x=el('button',id);x.type='button';x.textContent=label;x.onclick=fn;return x};
const release=script.dataset.version,versionFooter=el('footer','goldy-release-version');
function drawVersion(root){if(!root||!release)return;const labelText=(lang==='zh'?'版本号：':'Version: ')+brand+' '+release;if(versionFooter.textContent!==labelText)versionFooter.textContent=labelText;const target=app==='english'&&root.id==='home-stage'?root.querySelector('.v48-scroll')||root:root;if(versionFooter.parentNode!==target||target.lastElementChild!==versionFooter)target.append(versionFooter);}
const host=el('div','goldy-onboarding');host.className='goldy-header-controls';const top=el('div');top.className='goldy-header-row';const picture=el('img');picture.src=logo;picture.alt='';picture.className='goldy-header-logo';const name=el('span');name.className='goldy-header-brand';name.textContent=brand;const actions=el('div');actions.className='goldy-header-icons';const languages=el('div');languages.className='goldy-header-languages';const userIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>';
const zh=btn('goldy-lang-zh','简体中文',()=>choose('zh')),en=btn('goldy-lang-en','English',()=>choose('en'));
const share=btn('goldy-header-share','',()=>{if(inlineProfile&&adapter.openShare){adapter.openShare();return}if(step)finish();menuOpen=!menuOpen;copyStatus.textContent='';delete copyStatus.dataset.result;delete menu.dataset.selected;draw()});share.innerHTML=icon;
const settings=btn('goldy-header-settings','',()=>{});settings.innerHTML=gear;
// Directly open the existing settings dialog via the narrow public adapter hook.
settings.onclick=()=>{menuOpen=false;draw();adapter.openSettings?.()};
const account=btn('goldy-header-account','',()=>{menuOpen=false;draw();adapter.openAccount?.()});account.innerHTML=userIcon;account.disabled=!adapter.openAccount;settings.disabled=!adapter.openSettings;const websiteHome=['english','memory'].includes(app)?btn('goldy-header-website','',()=>{location.assign(new URL(window.GoldyBrandRegistry?.apps?.website?.home||'/', 'https://goldy-apps.github.io').href)}):null;
if(websiteHome){websiteHome.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true" stroke-linejoin="round" stroke-linecap="round"><path d="M2.3 8a10.5 10.5 0 0 1 19.4 0M2.3 16a10.5 10.5 0 0 0 19.4 0M8 8c.7-4 2-6.5 4-6.5s3.3 2.5 4 6.5M8 16c.7 4 2 6.5 4 6.5s3.3-2.5 4-6.5M4 6h16M4 18h16" stroke-width="1.15"/><path d="m1.2 9.4 1.6 5.2 1.6-3.7L6 14.6l1.6-5.2m1.2 0 1.6 5.2 1.6-3.7 1.6 3.7 1.6-5.2m1.2 0 1.6 5.2 1.6-3.7 1.6 3.7 1.6-5.2" stroke-width="1.2"/></svg>';websiteHome.setAttribute('aria-label','官网首页 / Goldy Apps home');websiteHome.title='官网首页 / Goldy Apps home';host.classList.add('goldy-english-website-preview');actions.append(websiteHome);const css=el('style');css.textContent='body:is([data-goldy-header-app="english"],[data-goldy-header-app="memory"]) :is(#goldy-onboarding,#goldy-guide-header-sample,#goldy-language-header-sample).goldy-english-website-preview .goldy-header-icons{display:grid!important;grid-template-columns:repeat(4,minmax(0,1fr))!important;gap:0!important;min-width:0!important;width:100%!important;padding:0!important}body:is([data-goldy-header-app="english"],[data-goldy-header-app="memory"]) :is(#goldy-onboarding,#goldy-guide-header-sample,#goldy-language-header-sample).goldy-english-website-preview .goldy-header-icons button{width:100%!important;min-width:0!important;position:relative!important;margin:0!important;padding:0!important;--goldy-icon-position:0}body:is([data-goldy-header-app="english"],[data-goldy-header-app="memory"]) :is(#goldy-onboarding,#goldy-guide-header-sample,#goldy-language-header-sample).goldy-english-website-preview .goldy-header-icons button:nth-child(2){--goldy-icon-position:.3333333333}body:is([data-goldy-header-app="english"],[data-goldy-header-app="memory"]) :is(#goldy-onboarding,#goldy-guide-header-sample,#goldy-language-header-sample).goldy-english-website-preview .goldy-header-icons button:nth-child(3){--goldy-icon-position:.6666666667}body:is([data-goldy-header-app="english"],[data-goldy-header-app="memory"]) :is(#goldy-onboarding,#goldy-guide-header-sample,#goldy-language-header-sample).goldy-english-website-preview .goldy-header-icons button:nth-child(4){--goldy-icon-position:1}body:is([data-goldy-header-app="english"],[data-goldy-header-app="memory"]) :is(#goldy-onboarding,#goldy-guide-header-sample,#goldy-language-header-sample).goldy-english-website-preview .goldy-header-icons button svg{position:absolute!important;top:50%!important;left:calc((100% - 20px) * var(--goldy-icon-position))!important;transform:translateY(-50%)!important;width:20px!important;height:20px!important;max-width:none!important;margin:0!important}';document.head.append(css)}
actions.append(share,account,settings);top.append(picture,name,actions);languages.append(zh,en);host.append(top,languages);
const menu=el('section','goldy-share-menu'),menuTitle=el('strong'),menuClose=btn('goldy-share-close','×',()=>{menuOpen=false;draw()}),copy=btn('goldy-copy-link','',copyLink),install=btn('goldy-menu-install','',()=>{menu.dataset.selected='install';menuOpen=false;start(false)}),copyStatus=el('p','goldy-copy-status');copyStatus.setAttribute('role','status');menu.append(menuClose,menuTitle,copy,copyStatus,install);document.body.append(menu);
const launchLab=app==='english'?btn('goldy-notification-lab','',()=>{location.assign(new URL('/english/launch-test/?lang='+(lang||'zh'),location.origin).href)}):app==='memory'&&script.dataset.appLaunch==='1'?btn('goldy-notification-lab','',()=>{window.GoldyAppLaunch?.authorize?.()}):null;if(launchLab)menu.append(launchLab);
const backdrop=el('div','goldy-guide-backdrop');backdrop.hidden=true;backdrop.setAttribute('aria-hidden','true');document.body.append(backdrop);const panel=el('section','goldy-coachmark');panel.hidden=true;panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','goldy-guide-title');
const close=btn('goldy-coach-close','×',finish),title=el('h2','goldy-guide-title'),intro=el('p','goldy-guide-intro'),devices=el('div','goldy-guide-devices'),progress=el('div','goldy-guide-progress'),counter=el('p','goldy-guide-count'),help=el('h3','goldy-guide-help'),visual=el('div','goldy-guide-visual'),hint=el('p','goldy-guide-hint'),native=btn('goldy-native-install','',requestInstall),nav=el('div','goldy-guide-nav'),prev=btn('goldy-coach-prev','',()=>{if(busy)return;if(step===1&&app==='english'&&!standalone()&&!inlineHost){step=0;manualGuide=false;mktInstallReturn=false;status.textContent='';showLanguage();return}step=Math.max(1,step-1);status.textContent='';draw()}),next=btn('goldy-coach-next','',()=>{if(step>=total())finish();else{step++;status.textContent='';draw()}}),status=el('p','goldy-coach-status');status.setAttribute('role','status');
let device=ios?'ios':'android',directMode=false,manualGuide=false;
const appleBtn=btn('goldy-guide-ios','',()=>switchDevice('ios')),androidBtn=btn('goldy-guide-android','',()=>switchDevice('android'));devices.append(appleBtn,androidBtn);nav.append(prev,next);const guideBody=el('div','goldy-guide-body');guideBody.append(title,intro,devices,progress,counter,help,visual,hint,native,status);const guideHeader=el('div','goldy-guide-heading-row'),guideHeading=el('h2','goldy-guide-heading');guideHeader.append(guideHeading,close);panel.append(guideHeader,guideBody,nav);document.body.append(panel);
function switchDevice(v){device=v;step=1;directMode=v==='android'&&!!pending&&!ios&&!standalone();status.textContent='';draw()}
function total(){return device==='ios'?6:directMode?3:4}
const svg=(body,view='0 0 24 24')=>`<svg viewBox="${view}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const plus=svg('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7v10M7 12h10"/>'),menuIcon=svg('<path d="M5 7h14M5 12h10M5 17h14"/>'),dots=svg('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>');
const label=(zh,en)=>lang==='zh'?zh:en;
const appUrl=script.dataset.url||`https://goldy-apps.github.io/${app}/`;
const registryApp=window.GoldyBrandRegistry?.apps?.[app];const registeredBrand=registryApp&&(app==='website'?!Object.values(window.GoldyBrandRegistry.apps).some(x=>x.id!=='website'&&location.pathname.startsWith(x.home)):location.pathname.startsWith(registryApp.home))?registryApp:null;
const originalInstallName=script.dataset.installName||document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content||document.title||brand;
const localizedInstall=Boolean(registeredBrand||(script.dataset.installNameZh&&script.dataset.installNameEn&&script.dataset.manifestZh&&script.dataset.manifestEn));
const installName=()=>localizedInstall&&lang?(registeredBrand?.desktop[lang]||(lang==='en'?script.dataset.installNameEn:script.dataset.installNameZh)):originalInstallName;
// GA-INSTALL: full brand for share previews; separate approved short desktop name. Preserve default until explicit choice.
const shareName=()=>registeredBrand?.brand[lang]||(lang==='en'?brand:(script.dataset.brandZh||document.body.dataset.titleZh||brand));
function syncInstallName(){
 if(!localizedInstall||!valid(lang))return;
 const n=installName(),full=shareName(),locale=lang==='en'?'en':'zh-CN';
 document.documentElement.lang=locale;
 if(document.title!==full)document.title=full;
 const setMeta=(attribute,key,value)=>{let meta=document.querySelector('meta['+attribute+'="'+key+'"]');if(!meta){meta=el('meta');meta.setAttribute(attribute,key);document.head.append(meta)}if(meta.content!==value)meta.content=value};
 setMeta('name','apple-mobile-web-app-title',n);
 setMeta('name','application-name',n);
 setMeta('property','og:title',full);
 let link=document.querySelector('link[rel="manifest"]');
 const href=registeredBrand?registeredBrand.manifest[lang]+'?v='+((app==='mail'&&/^\d{8}-\d{4}$/.test(release||''))?release:window.GoldyBrandRegistry.revision):(lang==='en'?script.dataset.manifestEn:script.dataset.manifestZh);
 if(!link){link=el('link');link.rel='manifest';link.setAttribute('href',href);document.head.append(link);pending=null;directMode=false}
 else if(link.getAttribute('href')!==href){pending=null;directMode=false;link.setAttribute('href',href)}
}
function visualRow(mark,text){const row=el('div');row.className='goldy-guide-highlight goldy-guide-row';row.innerHTML=mark;const span=el('span');span.textContent=text;row.append(span);visual.append(row)}
function toolbar(){const bar=el('div');bar.className='goldy-guide-toolbar';bar.innerHTML=`<span class="goldy-guide-round">${svg('<path d="m14 6-6 6 6 6"/>')}</span><span class="goldy-guide-address"><span class="goldy-guide-highlight">${device==='ios'?menuIcon:dots}</span><span class="goldy-guide-domain"></span>${svg('<path d="M19 8a8 8 0 1 0 1 7M19 3v5h-5"/>')}</span><span class="goldy-guide-round">${svg('<rect x="3" y="3" width="13" height="13" rx="2"/><rect x="8" y="8" width="13" height="13" rx="2" fill="white"/>')}</span>`;bar.querySelector('.goldy-guide-domain').textContent=new URL(appUrl).host;visual.append(bar)}
function moreChoices(){const grid=el('div');grid.className='goldy-guide-more';const data=[[svg('<rect x="8" y="7" width="12" height="14" rx="2"/><path d="M15 7V3H4v14h4"/>'),label('拷贝','Copy')],[svg('<path d="M6 3h12v18l-6-5-6 5z"/>'),label('添加到“书签”','Add Bookmark')],[svg('<circle cx="6" cy="12" r="4"/><circle cx="18" cy="12" r="4"/><path d="M10 12h4"/>'),label('添加到阅读列表','Add to Reading List')],[svg('<path d="m6 9 6 6 6-6"/>'),label('查看更多','More')]];data.forEach(([mark,text],i)=>{const item=el('div');item.className=i===3?'goldy-guide-highlight':'';const circle=el('span');circle.className='goldy-guide-round';circle.innerHTML=mark;const caption=el('span');caption.textContent=text;item.append(circle,caption);grid.append(item)});visual.append(grid)}
function confirmView(){const card=el('div');card.className='goldy-guide-confirm';const head=el('div');head.className='goldy-guide-confirm-head';const x=el('span');x.className='goldy-guide-round';x.textContent='×';const name=el('b');name.textContent=t().install;const add=el('span');add.className='goldy-guide-add';add.textContent=label('添加','Add');const addFrame=el('span');addFrame.className='goldy-guide-add-frame';addFrame.append(add);head.append(x,name,addFrame);const appInfo=el('div');appInfo.className='goldy-guide-app-info';const img=el('img');img.src=installLogo;img.alt='';const txt=el('div');const n=el('div');n.textContent=installName();const u=el('small');u.textContent=appUrl;txt.append(n,u);appInfo.append(img,txt);const toggle=el('div');toggle.className='goldy-guide-toggle';const cap=el('span');cap.textContent=label('作为网页 App 打开','Open as Web App');const sw=el('span');sw.className='goldy-guide-switch';sw.setAttribute('aria-label',label('开启','On'));toggle.append(cap,sw);const note=el('p');note.textContent=label('将在主屏幕添加图标，以便你快速访问此网站。','An icon will be added to your Home Screen for quick access.');card.append(head,appInfo,toggle,note);visual.append(card)}
function lastView(){const sample=host.cloneNode(true);sample.id='goldy-guide-header-sample';sample.removeAttribute('hidden');sample.setAttribute('aria-hidden','true');sample.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));const buttons=sample.querySelectorAll('button');buttons.forEach(x=>{x.disabled=true;x.tabIndex=-1});buttons[websiteHome?1:0]?.classList.add('goldy-guide-highlight');visual.append(sample);const sub=el('div');sub.className='goldy-guide-permanent';const h=el('strong');h.textContent=t().share;const cp=el('div');cp.textContent=t().copy;const item=el('div');item.className='goldy-guide-row goldy-guide-highlight';item.innerHTML=plus;const text=el('span');text.textContent=t().install;item.append(text);sub.append(h,cp,item);visual.append(sub)}
function renderGuide(){const s=t(),cn=lang==='zh',n=total();step=Math.min(step,n);devices.hidden=step!==1;title.textContent=label('如何把我添加到主屏幕','How to add me to your Home Screen');intro.textContent=label('请先完整查看指引，再操作。','Please read the full guide before you begin.');appleBtn.textContent=label('苹果手机','iPhone');androidBtn.textContent=label('安卓手机','Android');appleBtn.setAttribute('aria-pressed',String(device==='ios'));androidBtn.setAttribute('aria-pressed',String(device==='android'));progress.replaceChildren();for(let i=1;i<=n;i++){let segment=el('span');if(i<=step)segment.className='active';progress.append(segment)}counter.textContent=cn?`第 ${step} 步，共 ${n} 步`:`Step ${step} of ${n}`;visual.replaceChildren();hint.textContent='';native.hidden=true;prev.textContent=label('上一步','Previous');prev.disabled=busy||(step===1&&!(app==='english'&&!standalone()&&!inlineHost));next.textContent=step===n?label('完成','Done'):s.next;next.disabled=busy;native.textContent=s.install;native.disabled=busy;
if(step===n){help.textContent=label('以后在首页这里找到安装指引','Find the installation guide here anytime.');lastView();return}
if(device==='ios'){switch(step){case 1:help.textContent=label('点击浏览器底部菜单 ↓','Tap the bottom browser menu ↓');toolbar();hint.textContent=label('如已看到浏览器原生共享图标，可直接进入第二步。不同浏览器布局可能不同。','If you see the native Share icon, go to step 2. Browser layouts may vary.');break;case 2:help.textContent=label('点击浏览器底部菜单里的「共享」','Tap Share in the bottom browser menu');visualRow(icon,label('共享','Share'));break;case 3:help.textContent=label('点击共享窗口底部的「查看更多」','Tap More at the bottom of Share');moreChoices();hint.textContent=label('若已看到「添加到主屏幕」，可直接进入下一步。','If Add to Home Screen is already visible, go to the next step.');break;case 4:help.textContent=label('点击共享菜单里的「添加到主屏幕」','Tap Add to Home Screen in Share');visualRow(plus,s.install);break;case 5:help.textContent=label('点击确认窗口右上角的「添加」','Tap Add at the top right');confirmView();break;}return}
if(directMode){if(step===1){help.textContent=label('点击下方的「添加到主屏幕」','Tap Add to Home Screen below');native.hidden=false;native.disabled=busy||!pending;hint.textContent=s.ready;}else{help.textContent=label('点击系统窗口的「安装」','Tap Install in the system prompt');visualRow(plus,label('安装','Install'));}return}
if(step===1){help.textContent=label('点击浏览器菜单','Tap the browser menu');toolbar()}else if(step===2){help.textContent=label('在浏览器菜单选择「安装应用」或「添加到主屏幕」','In browser menu, tap Install or Add to Home Screen');visualRow(plus,label('安装应用 / 添加到主屏幕','Install app / Add to Home Screen'))}else{help.textContent=label('点击系统窗口的「安装」或「添加」','Tap Install or Add in the system prompt');visualRow(plus,label('安装 / 添加','Install / Add'))}}
// First language choice is a page of the very same guide, not a separate dialog.
const chooser=el('div','goldy-language-choice'),heading=el('h2','goldy-language-title'),subtitle=el('p'),choiceStatus=el('p');heading.textContent='Choose Your Language';subtitle.textContent='请选择您的语言';
const languageSample=host.cloneNode(true);languageSample.id='goldy-language-header-sample';languageSample.removeAttribute('hidden');languageSample.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));languageSample.querySelectorAll('.goldy-header-icons button').forEach(x=>{x.dataset.originalDisabled=String(x.disabled);x.disabled=true;x.tabIndex=-1;x.setAttribute('aria-hidden','true')});
const languageButtons=languageSample.querySelectorAll('.goldy-header-languages button');languageButtons.forEach((x,i)=>{const v=i===0?'zh':'en';x.id='goldy-choose-'+v;x.disabled=false;x.onclick=()=>choose(v);x.setAttribute('aria-pressed','false')});
const reminder=el('div','goldy-language-reminder'),reminderEn=el('p'),reminderZh=el('p');reminderEn.textContent='You can change your language here anytime.';reminderZh.textContent='以后也可以在这里随时切换语言。';reminder.append(reminderEn,reminderZh);choiceStatus.setAttribute('role','status');const languageTitles=el('div','goldy-language-titles');languageTitles.append(heading,subtitle);chooser.append(languageTitles,languageSample,reminder,choiceStatus);guideHeader.after(chooser);
// Marketing first guide, independent account pages and theme settings.
const mktPalettes=[['classic','经典','Classic','#FFFFFF','#333333','#BDBDBD','#F5F6F7','#E5E7EB'],['gold','香槟流金','Champagne Gold','#D9B36A','#79521E','#D8C08A','#FFF7DF','#ECD29A'],['pink','流金珠光粉','Pearl Pink','#E8A4C0','#934C6C','#E6B8CD','#FFF4F6','#F3CBDC'],['green','流金翡翠绿','Emerald Green','#85BF9B','#286745','#9CC8A5','#F3FFF2','#C5E5C5'],['blue','冰蓝琉璃','Crystal Blue','#9DBCE5','#33568D','#B0C8E3','#F2F7FF','#C6DDF5'],['purple','紫晶流光','Amethyst','#B79AD9','#654280','#CBB1E2','#FAF4FF','#DCC5EF'],['sapphire','深蓝星光','Sapphire Blue','#7298CD','#264D89','#8DAED9','#EDF6FF','#A8BDE8']].map(p=>Array.isArray(adapter.themePalette?.[p[0]])&&adapter.themePalette[p[0]].length===8?adapter.themePalette[p[0]]:p);
const accountEnabled=script.dataset.accountMode!=='local';
const mkt=true,mktKey=script.dataset.themeKey||`goldy.${app}.theme`,mktDone=script.dataset.guideDoneKey||`goldy.${app}.first-guide-v2`;let mktMode='first',mktReturn='first',mktColor=mktPalettes.find(p=>p[0]===read(mktKey))||mktPalettes.find(p=>p[0]===script.dataset.defaultTheme)||mktPalettes[5];
const mktTr=(z,e)=>lang==='en'?e:z;
// First-use entry: the browser may capture the same-origin app link; never claim installation or authentication from navigation alone.
let mktFirstAuth=false,mktFirstChecking=false,mktLaunchHint=false,mktEntrySelection='',mktInstallReturn=false;
try{const u=new URL(location.href);if(u.searchParams.get('goldy-open')==='1'){mktLaunchHint=true;u.searchParams.delete('goldy-open');history.replaceState(history.state,'',u)}}catch{}
function mktOpenAppSection(){
 const x=mktNode('section','mkt-custom mkt-app-entry');
 const hint=mktNode('p','mkt-app-hint',mktLaunchHint?mktTr('如果未自动打开，请从设备桌面打开 APP。','If the app did not open automatically, open it from your Home Screen or desktop.'):'');
 hint.setAttribute('role','status');hint.hidden=!mktLaunchHint;
 const tell=()=>{mktLaunchHint=true;hint.hidden=false;hint.textContent=mktTr('如果未自动打开，请从设备桌面打开 APP。','If the app did not open automatically, open it from your Home Screen or desktop.')};
 const supportsLink=app!=='english'&&!ios&&/Chrome|Chromium|Edg|CriOS/i.test(navigator.userAgent);
 let open;
 if(supportsLink){
  const dest=new URL(appUrl,location.href);
  if(dest.origin===location.origin){dest.searchParams.set('goldy-open','1');open=mktNode('a','mkt-primary mkt-app-open',mktTr('打开 APP','Open APP'));open.href=dest.href;open.target='_blank';open.rel='noopener';open.addEventListener('click',tell)}
 }
 if(!open&&app==='english'){
  // A real user-activated in-scope link lets supported systems route to the installed APP.
  // The destination checks standalone mode before sending local or remote notifications.
  const dest=new URL('/english/launch-test/',location.origin);dest.searchParams.set('local','1');dest.searchParams.set('lang',lang||'zh');
  open=mktNode('a','mkt-primary mkt-app-open',mktTr('打开 APP','Open APP'));open.href=dest.href;open.addEventListener('click',()=>{hint.hidden=false;hint.textContent=mktTr('正在打开 APP…','Opening APP…')});
 }
 if(!open){open=mktLink(mktTr('打开 APP','Open APP'),tell,'mkt-primary mkt-app-open');open.disabled=false}
 const add=mktLink('',()=>{if(!lang)return;mktInstallReturn=true;choosing=false;start(false)},'mkt-app-secondary');
 const reg=mktLink('',()=>{if(!lang)return;mktFirstAuth=true;mktAccountGo('register')},'mkt-app-secondary');
 const decorate=(button,kind,graphic,caption)=>{button.classList.add('goldy-entry-action');button.innerHTML=graphic;const span=el('span');span.textContent=caption;button.append(span);button.setAttribute('aria-pressed',String(mktEntrySelection===kind));button.addEventListener('click',()=>{mktEntrySelection=kind;for(const b of x.querySelectorAll('.goldy-entry-action'))b.setAttribute('aria-pressed',String(b===button))},{capture:true});};
 decorate(open,'open',svg('<path d="M13 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7M14 3h7v7M21 3 11 13"/>'),mktTr('打开 APP','Open APP'));
 decorate(add,'add',plus,mktTr('添加 APP','Add APP'));
 decorate(reg,'register',svg('<path d="m4 16-1 5 5-1L21 7l-4-4L4 16ZM14 6l4 4"/>'),mktTr('注册账号','Register'));
 add.disabled=!lang;reg.disabled=!lang||!window.GoldyAccount?.available;
 const row=mktNode('div','goldy-entry-row');row.append(open,add);if(accountEnabled)row.append(reg);else row.classList.add('goldy-entry-local');x.append(row,hint);return x
}
function mktRestoreStandalone(){
 if(!standalone()||!lang||!choosing||mktMode!=='first'||mktFirstChecking||mktFirstAuth)return;
 mktFirstChecking=true;
 Promise.resolve(accountEnabled?window.GoldyAccount?.whenReady?.():{ready:true,user:null}).then(s=>{
  mktFirstChecking=false;
  if(!standalone()||!lang||!choosing||mktMode!=='first')return;
  if(!accountEnabled||(s?.ready&&s.user?.emailVerified)){mktComplete();return}
  if(s?.ready){mktFirstAuth=true;draw()}
 }).catch(()=>{mktFirstChecking=false});
}
function mktPalette(p){mktColor=p;document.body.dataset.marketingPalette=p[0];document.body.dataset.goldyActiveTheme=p[0];const r=document.documentElement.style,classic=p[0]==='classic',gradient=classic?'#fff':`linear-gradient(125deg,${p[3]},#fff 40%,${p[6]} 72%,${p[3]})`;const vals={'--gh-ink':p[4],'--gh-border':p[5],'--gh-soft':p[6],'--gh-selected':p[7],'--goldy-theme-base':p[3],'--ga-ink':p[4],'--ga-edge':p[5],'--ga-soft':p[6],'--ga-light':p[6],'--ga-mid':p[7],'--ga-deep':p[3],'--ga-gradient':gradient,'--ga-selected':classic?'#e5e7eb':`linear-gradient(135deg,${p[6]},${p[7]},${p[6]})`,'--ga-action':'var(--ga-selected)','--ga-white':'#fff','--goldy-page-bg':({classic:'#FFFFFF',gold:'#FFFDF8',pink:'#FFFBFD',green:'#FDFFFD',blue:'#FAFCFF',purple:'#FDFBFF',sapphire:'#FAFCFF'}[p[0]]||'#FFFFFF')};for(const [k,v] of Object.entries(vals)){r.setProperty(k,v);document.body.style.setProperty(k,v);}write(mktKey,p[0]);}
function mktBrand(root){if(!mkt||!root)return;document.body.dataset.marketingLang=lang||'zh';const n=root.querySelector('.goldy-header-brand');if(n){const value=mktTr(document.body.dataset.titleZh||script.dataset.brandZh||brand,document.body.dataset.titleEn||brand);if(n.textContent!==value)n.textContent=value;}}
function mktNode(tag,cls,txt){const x=el(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x}
function mktLink(txt,fn,cls='mkt-link'){const x=btn(null,txt,fn);x.className=cls;return x}
const mktBody=el('div','mkt-custom-body');mktBody.className='mkt-custom';
// GA-FIRST 20261217-1611: one live shared layout; no authentication or business-data changes.
const entryStyle=el('style','goldy-guide-entry-layout');entryStyle.textContent=`
body[data-goldy-guide-owner="english"] #goldy-coachmark[data-mkt-visual="first"] #goldy-language-choice{gap:0}
body[data-goldy-guide-owner="english"] #goldy-coachmark[data-mkt-visual="first"] #mkt-custom-body{gap:0}
body[data-goldy-guide-owner="english"] #goldy-coachmark #goldy-language-choice .mkt-app-entry{display:flex;flex-direction:column;gap:6px;padding:clamp(14px,3.4vh,26px) 0;flex:none}
#goldy-coachmark .goldy-entry-row{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;width:100%;min-width:0}
#goldy-coachmark .goldy-entry-row.goldy-entry-local{grid-template-columns:repeat(2,minmax(0,1fr))}
body[data-goldy-guide-owner="english"] #goldy-coachmark[data-mkt-visual="first"] #goldy-language-choice .goldy-entry-row .goldy-entry-action{display:flex;align-items:center;justify-content:center;gap:4px;width:100%;min-width:0;height:40px;min-height:40px;margin:0;padding:0 3px;box-sizing:border-box;border:1px solid var(--gh-border);border-radius:9px;background:#fff;color:var(--gh-ink);font-size:clamp(11px,3.2vw,14px);font-weight:400;line-height:1;white-space:nowrap;text-decoration:none;box-shadow:none}
body[data-goldy-guide-owner="english"] #goldy-coachmark[data-mkt-visual="first"] #goldy-language-choice .goldy-entry-action[aria-pressed="true"],body[data-goldy-guide-owner="english"] #goldy-coachmark[data-mkt-visual="first"] #goldy-language-choice .goldy-entry-action:active{background:var(--mkt-ref-swatch,var(--ga-deep));border-color:var(--gh-border)}
#goldy-coachmark .goldy-entry-action svg{width:16px;height:16px;flex:none;stroke:currentColor;fill:none}
#goldy-coachmark .goldy-entry-action:disabled{opacity:.5;cursor:default}
#goldy-coachmark .mkt-app-hint[hidden]{display:none}
#goldy-coachmark .mkt-app-hint{font-size:12px;line-height:1.4;color:#818b85;margin:0}
body[data-goldy-guide-owner="english"] #goldy-coachmark[data-mkt-visual="first"] #goldy-language-choice .mkt-account{padding-top:0;flex:none}
body[data-goldy-guide-owner="english"] #goldy-coachmark #goldy-language-choice .mkt-account:has(.mkt-account-form):has(.mkt-links > button+button){display:grid;grid-template-columns:repeat(3,minmax(0,1fr));column-gap:6px;row-gap:9px}
#goldy-coachmark .mkt-account:has(.mkt-account-form):has(.mkt-links > button+button)>:not(form):not(.mkt-links),#goldy-coachmark .mkt-account:has(.mkt-links > button+button)>.mkt-account-form>:not(button[type="submit"]){grid-column:1/-1}
#goldy-coachmark .mkt-account:has(.mkt-account-form):has(.mkt-links > button+button)>:is(.mkt-account-form,.mkt-links){display:contents}
body[data-goldy-guide-owner="english"] #goldy-coachmark #goldy-language-choice .mkt-account:has(.mkt-links > button+button) :is(.mkt-account-form>button[type="submit"],.mkt-links>button){display:flex;align-items:center;justify-content:center;width:100%;min-width:0;height:36px;min-height:36px;padding:0 3px;margin:0;border:1px solid var(--gh-border);border-radius:8px;background:#fff;color:var(--gh-ink);box-shadow:none;font-size:clamp(10px,3.1vw,13px);font-weight:400;line-height:1.1;text-align:center;white-space:normal}
body[data-goldy-guide-owner="english"] #goldy-coachmark #goldy-language-choice .mkt-account:has(.mkt-links > button+button) .mkt-account-form>button[type="submit"]{grid-column:1;background:var(--mkt-ref-swatch,var(--ga-deep))}
#goldy-coachmark .mkt-account:has(.mkt-links > button+button) .mkt-links>button:first-child{grid-column:2}
#goldy-coachmark .mkt-account:has(.mkt-links > button+button) .mkt-links>button:last-child{grid-column:3}
#goldy-coachmark .mkt-account:has(.mkt-links > button+button)>h3{grid-row:1}
#goldy-coachmark .mkt-account:has(.mkt-links > button+button)>p:first-child{grid-row:7}
#goldy-coachmark[data-mkt-visual="first"]{overflow-y:auto}
@media(max-width:350px){#goldy-coachmark .goldy-entry-action svg{width:13px;height:13px}#goldy-coachmark .goldy-entry-row{gap:4px}}
`;document.head.append(entryStyle);
const mktMail=svg('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>'),mktLock=svg('<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>'),mktEye=svg('<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>');
function mktField(text,pass){const x=mktNode('div','mkt-field');x.innerHTML=pass?mktLock:mktMail;const input=mktNode('input','mkt-input');input.type=pass?'password':'email';input.placeholder=text;input.setAttribute('aria-label',text);x.append(input);if(pass){const eye=mktLink('',()=>{const show=input.type==='password';input.type=show?'text':'password';eye.setAttribute('aria-pressed',String(show));eye.setAttribute('aria-label',show?mktTr('隐藏密码','Hide password'):mktTr('显示密码','Show password'))},'mkt-eye-btn');eye.innerHTML=mktEye;eye.setAttribute('aria-pressed','false');eye.setAttribute('aria-label',mktTr('显示密码','Show password'));x.append(eye)}return x}
function mktThemeSection(){const x=mktNode('section','mkt-custom mkt-theme-section'),dots=mktNode('div','mkt-theme-dots');x.append(mktNode('h3','',mktTr('请定制您的主题色','Customize Your Theme')));for(const p of mktPalettes){if(mktMode==='first'&&p[0]==='classic')continue;const d=mktLink('',()=>{mktPalette(p);draw()},'mkt-theme-dot');d.setAttribute('aria-label',mktTr(p[1],p[2]));d.setAttribute('aria-pressed',String(p===mktColor));d.disabled=!lang;const s=mktNode('span','',p===mktColor?'✓':'');s.style.background=p[3];d.append(s);dots.append(d)}x.append(dots,mktNode('p','mkt-theme-name',mktTr(mktColor[1],mktColor[2])));const hint=mktNode('p','mkt-theme-hint');hint.append(document.createTextNode(mktTr('以后可随时在','Change your theme in')));hint.insertAdjacentHTML('beforeend',gear);hint.append(document.createTextNode(mktTr('设置中更换主题色','Settings anytime')));x.append(hint);return x}
function mktAccountSection(){const service=window.GoldyAccount;if(!service?.available){const x=mktNode('section','mkt-custom mkt-account');x.append(mktNode('p','mkt-description',mktTr('账号组件未加载，请刷新后重试。','Account component failed to load. Refresh and try again.')));return x}return service.mount({mode:mktMode,lang,tr:mktTr,node:mktNode,link:mktLink,field:mktField,go:mktAccountGo,finish:mktAccountFinish,localNoticeZh:script.dataset.localNoticeZh||'登录使用统一 Goldy Account。业务数据同步以本应用实际功能为准。',localNoticeEn:script.dataset.localNoticeEn||'Sign in with your shared Goldy Account. Data synchronization depends on this app’s actual capabilities.'})}
function mktAccountGo(next){window.GoldyAccount?.clear();if(next==='back'){mktMode=mktReturn;draw();return}if(mktMode==='first'||mktMode==='account')mktReturn=mktMode;mktMode=next;draw()}
function mktAccountFinish(){window.GoldyAccount?.clear();if(mktMode==='first'||mktReturn==='first'){mktComplete();return}choosing=false;mktMode='first';draw()}
function mktAccountDeepLink(){if(!accountEnabled||!mkt||!lang||new URLSearchParams(location.search).get('account')!=='1')return false;const u=new URL(location.href);u.searchParams.delete('account');history.replaceState(history.state,'',u);mktOpen('account');return true}
function mktComplete(){if(!lang)return;window.GoldyAccount?.clear();write(mktDone,'1');write(mktKey,mktColor[0]);choosing=false;mktMode='first';mktFirstAuth=false;mktLaunchHint=false;draw()}
function mktOpen(mode){if(inlineHost)unmountInlineInstall(true);if(!accountEnabled&&['account','register','reset','verify'].includes(mode))return;window.GoldyAccount?.clear();mktMode=mode;if(mode==='account')mktReturn='account';choosing=true;menuOpen=false;step=0;draw()}
function mktClose(){window.GoldyAccount?.clear();if(['register','reset','verify'].includes(mktMode)){mktMode=mktReturn;draw();return}if(mktMode==='first'){mktComplete();return}choosing=false;mktMode='first';draw()}
function mktRender(){if(!mkt)return;mktBrand(host);mktBrand(languageSample);mktBrand(document.getElementById('goldy-guide-header-sample'));account.disabled=!accountEnabled||!window.GoldyAccount?.available;settings.disabled=!adapter.openSettings;account.setAttribute('aria-label',mktTr('账号登录','Account login'));settings.setAttribute('aria-label',mktTr('设置','Settings'));account.title=account.getAttribute('aria-label');settings.title=settings.getAttribute('aria-label');const accountView=['account','register','reset','verify'].includes(mktMode);account.setAttribute('aria-pressed',String(choosing&&accountView));settings.setAttribute('aria-pressed',String(choosing&&mktMode==='settings'));panel.dataset.mktVisual=choosing?(accountView?'register':mktMode):'';panel.dataset.accountView=choosing&&accountView?mktMode:'';panel.dataset.accountOrigin=choosing&&accountView?mktReturn:'';if(choosing&&(mktMode==='first'||accountView)){panel.style.setProperty('--mkt-ref-swatch',mktColor[3]);panel.style.setProperty('--mkt-ref-light',mktColor[6]);}if(!choosing)return;const register=mktMode==='register',settingsMode=mktMode==='settings',first=mktMode==='first';guideHeading.textContent=register?mktTr('注册账号','Create Account'):mktMode==='reset'?mktTr('找回密码','Reset Password'):mktMode==='verify'?mktTr('验证电子邮箱','Verify Email'):settingsMode?mktTr('设置','Settings'):first?'User Guide · 使用指引':mktTr('登录您的账号','Sign in to Your Account');close.hidden=first;languageSample.hidden=settingsMode;languageSample.classList.toggle('mkt-register-header',accountView);chooser.classList.toggle('mkt-register-mode',accountView);mktBody.replaceChildren();if(settingsMode)mktBody.append(mktThemeSection());if(settingsMode){const ip=mktNode('a','mkt-skip',mktTr('知识产权保护','Intellectual Property'));ip.href='/ip/?app='+encodeURIComponent(app)+'&lang='+(lang==='en'?'en':'zh');ip.target='_blank';ip.rel='noopener noreferrer';mktBody.append(ip);}if(first&&!standalone()){if(lang&&accountEnabled)mktFirstAuth=true;mktBody.append(mktOpenAppSection());}if(first&&standalone()&&!mktFirstAuth){if(!lang){lang=/^zh/i.test(navigator.language||'')?'zh':'en';adapter.restore?.(lang)}mktBody.append(mktNode('p','mkt-app-hint',mktTr('正在恢复登录状态…','Restoring your sign-in…')));mktRestoreStandalone()}if(!settingsMode&&accountEnabled&&(!first||mktFirstAuth))mktBody.append(mktAccountSection());if((first&&mktFirstAuth)||settingsMode||(accountView&&mktReturn==='first')){const skip=mktLink(settingsMode?mktTr('完成','Done'):first?(accountEnabled?mktTr('暂不登录，继续使用 ›','Skip for now & continue ›'):mktTr('继续使用 ›','Continue ›')):mktTr('‹ 返回使用指引','‹ Back to User Guide'),()=>{if(first)mktComplete();else mktClose()},'mkt-skip');skip.disabled=!lang;mktBody.append(skip)}}
if(mkt){adapter.openAccount=()=>mktOpen('account');adapter.canOpenAccount=()=>accountEnabled&&!!window.GoldyAccount?.available;languageTitles.remove();reminder.remove();chooser.append(mktBody);mktPalette(mktColor);account.onclick=()=>{if(accountEnabled&&window.GoldyAccount?.available)mktOpen('account')};settings.onclick=()=>{if(adapter.openSettings){menuOpen=false;draw();adapter.openSettings()}};close.onclick=()=>choosing?mktClose():finish();}


function showLanguage(){if(mkt){mktMode='first';mktFirstAuth=false;mktLaunchHint=false;mktEntrySelection='';}choosing=true;menuOpen=false;choiceStatus.textContent='';draw()}
function cancelLanguage(e){if(e.key==='Escape'&&choosing&&lang){choosing=false;draw()}}
window.addEventListener('keydown',cancelLanguage);
function attach(){const anchor=document.querySelector('[data-goldy-header-anchor]');if(anchor&&host.parentNode!==anchor)anchor.append(host);if(!anchor)return;if(app==='english'&&(document.getElementById('home-stage')||document.body.hasAttribute('data-goldy-english-me'))){document.body.dataset.goldyEnglishHeaderLang=lang||'zh';const value=lang==='en'?brand:'金耀魔法英语';if(name.textContent!==value)name.textContent=value;name.style.removeProperty('font-size');const a=name.clientWidth;if(a>0){const range=document.createRange();range.selectNodeContents(name);const w=range.getBoundingClientRect().width;if(w>a){const size=parseFloat(getComputedStyle(name).fontSize);name.style.setProperty('font-size',(size*a/w*.99)+'px','important')}}return;}const available=top.clientWidth-picture.offsetWidth-actions.offsetWidth-12;if(available>0){name.style.fontSize='';const measured=name.scrollWidth;if(measured>available)name.style.fontSize=(parseFloat(getComputedStyle(name).fontSize)*available/measured)+'px';}}
function fitGuideTitles(){for(const x of [guideHeading,title,help,heading,subtitle]){if(!x.getClientRects().length)continue;x.style.fontSize='';const w=x.clientWidth;if(!w)continue;const size=parseFloat(getComputedStyle(x).fontSize);if(x.scrollWidth>w)x.style.fontSize=(size*w/x.scrollWidth*.98)+'px';}}
// Preserve each app's original inert state, including separate navigation and header siblings.
const inertBefore=new Map();
function syncInert(open,root){
 const targets=script.dataset.modalTargets?[...document.querySelectorAll(script.dataset.modalTargets)]:root?[root]:[];
 if(open){for(const target of targets){if(target.contains(panel)||target.contains(backdrop)||target===menu)continue;if(!inertBefore.has(target))inertBefore.set(target,target.inert);target.inert=true;}}
 else{for(const [target,old] of inertBefore)target.inert=old;inertBefore.clear();}
}
function draw(){if(inlineHost&&!inlineHost.isConnected)unmountInlineInstall(false);syncInstallName();const root=document.querySelector(script.dataset.contentRoot||'#app');host.hidden=false;attach();drawVersion(root);const s=t();if(adapter.canOpenAccount)account.disabled=!adapter.canOpenAccount();if(adapter.canOpenSettings)settings.disabled=!adapter.canOpenSettings();zh.disabled=lang==='zh';en.disabled=lang==='en';zh.setAttribute('aria-pressed',String(lang==='zh'));en.setAttribute('aria-pressed',String(lang==='en'));if(websiteHome){websiteHome.setAttribute('aria-label',lang==='zh'?'官网首页':'Goldy Apps home');websiteHome.title=websiteHome.getAttribute('aria-label')}share.setAttribute('aria-label',s.share);share.setAttribute('aria-expanded',String(menuOpen));settings.setAttribute('aria-label',lang==='zh'?(settings.disabled?'设置尚未开放':'设置'):(settings.disabled?'Settings unavailable':'Settings'));account.setAttribute('aria-label',lang==='zh'?(account.disabled?'账号登录尚未开放':'账号登录'):(account.disabled?'Account login unavailable':'Account login'));account.title=account.getAttribute('aria-label');settings.title=settings.getAttribute('aria-label');menu.hidden=!lang||!menuOpen;menuTitle.textContent=s.share;menuClose.setAttribute('aria-label',s.close);setShareLabel(copy,s.copy,'copy');setShareLabel(install,s.install,'install');if(launchLab)launchLab.textContent=mktTr('APP 唤醒与授权','App launch & authorization');install.title=pending?s.install:s.how;install.hidden=false;panel.hidden=inlineHost?false:!choosing&&(!lang||!step||(standalone()&&!manualGuide));backdrop.hidden=!!inlineHost||panel.hidden;syncInert(!inlineHost&&!panel.hidden,root);document.body.classList.toggle('goldy-guide-open',!inlineHost&&!panel.hidden);chooser.hidden=!choosing;guideBody.hidden=choosing;nav.hidden=choosing;panel.dataset.stage=choosing?'language':'guide';guideHeading.textContent=choosing&&!lang?'User Guide · 使用指引':label('使用指引','User Guide');close.hidden=choosing;panel.setAttribute('aria-labelledby',inlineHost?'goldy-guide-title':'goldy-guide-heading');languageButtons.forEach((x,i)=>x.setAttribute('aria-pressed',String(lang===(i===0?'zh':'en'))));if(!choosing&&step&&(!standalone()||manualGuide)){renderGuide()}panel.dataset.step=String(step);if(mkt)mktRender();fitGuideTitles();close.setAttribute('aria-label',s.close);if(menuOpen){const r=host.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight,vw=document.documentElement.clientWidth,vh=window.innerHeight;const left=Math.max(8,Math.min(r.left+8,vw-w-8));const below=r.bottom+6,above=r.top-h-6;const top=below+h<=vh-8?below:above>=8?above:Math.max(8,vh-h-8);menu.style.left=left+'px';menu.style.right='auto';menu.style.top=top+'px';}}
// GA-FIRST / GA-INSTALL 20261220-1525: one automatic presentation per account/day.
const seriesInstallApps=['english','ledger','drive','destiny','period','marketing','memory','world','mail','resume','website'];
const legacyInstallKey=id=>`goldy.${id}.install-guide.auto-day.v1`;
const dailyPrefix='goldy.apps.guide.auto-day.v3:',migrationKey='goldy.apps.guide.migrated.v3';
const dayKey=uid=>dailyPrefix+(uid?encodeURIComponent(uid):'guest');
function installLocalDay(){const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
function claimGuideDay(uid){
 const today=installLocalDay(),k=dayKey(uid),guest=dayKey(null);
 const legacy=!read(migrationKey)&&(read('goldy.apps.install-guide.auto-day.v2')===today||seriesInstallApps.some(id=>read(legacyInstallKey(id))===today));
 if(legacy||read(k)===today||(uid&&read(guest)===today)){write(k,today);write(migrationKey,'1');return false}
 // If storage is blocked, fail closed rather than nag on every navigation.
 write(k,today);write(migrationKey,'1');return read(k)===today;
}
async function claimAutomatic(){
 let s;try{s=accountEnabled?await window.GoldyAccount?.whenReady?.():{ready:true,user:null}}catch{return false}
 if(!s?.ready)return false;
 const claim=()=>claimGuideDay(s.user?.uid);
 // Cross-tab concurrency: do not present unless the shared lock can be acquired.
 try{return navigator.locks?.request?await navigator.locks.request('goldy.apps.guide.auto-day.v3',claim):false}catch{return false}
}
window.addEventListener('goldy:account-state',()=>{const user=window.GoldyAccount?.state?.(),uid=user?.uid;if(uid&&read(dayKey(null))===installLocalDay())write(dayKey(uid),installLocalDay());if(user?.emailVerified&&lang&&choosing&&mktMode==='first'&&mktFirstAuth)mktComplete()});
function showInstallGuide(){device=ios?'ios':'android';directMode=device==='android'&&!!pending&&!standalone();step=1;status.textContent='';draw()}
async function start(first){if(inlineHost){if(first){draw();return}unmountInlineInstall(false)}manualGuide=first===false;menuOpen=false;if(manualGuide){showInstallGuide();return}if(standalone()||!lang||choosing||step){draw();return}
 if(await claimAutomatic()&&!inlineHost&&!manualGuide&&!standalone()&&lang&&!choosing&&!step)showInstallGuide();else draw()
}
function finish(){if(inlineHost){unmountInlineInstall(true);draw();return}step=0;manualGuide=false;if(mktInstallReturn){mktInstallReturn=false;choosing=true;mktMode='first';}draw()}
function unmountInlineInstall(notify=false){if(!inlineHost)return;const done=inlineDone;inlineHost=null;inlineDone=null;step=0;manualGuide=false;panel.hidden=true;panel.removeAttribute('data-inline-profile');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');document.body.append(panel);if(notify)done?.()}
function mountInlineInstall(target,done){if(!inlineProfile||!target?.isConnected||!lang||choosing)return false;if(inlineHost===target){draw();return true}if(inlineHost)unmountInlineInstall(false);inlineHost=target;inlineDone=done;menuOpen=false;manualGuide=true;device=ios?'ios':'android';directMode=device==='android'&&!!pending&&!standalone();step=1;status.textContent='';panel.dataset.inlineProfile='true';panel.setAttribute('role','region');panel.removeAttribute('aria-modal');target.append(panel);draw();return true}
function choose(v){try{if(adapter.set?.(v)===false)throw Error()}catch{choiceStatus.textContent=strings[v].error;return}const first=!lang;lang=v;write(key,v);write(confirmed,'1');write(sharedLanguageKey,v);syncInstallName();adapter.afterSet?.(v);adapter.afterRender?.(v);window.dispatchEvent(new CustomEvent('goldy:brand-languagechange',{detail:{app,lang:v}}));document.body.classList.remove('goldy-language-required');if(mkt&&choosing){draw();return}choosing=false;draw();if(first)start(true)}
async function requestInstall(){if(busy||!pending||standalone()||ios||device!=='android')return;const e=pending;pending=null;busy=true;draw();try{await e.prompt();const r=await e.userChoice;if(r?.outcome==='accepted'){step=total()}else{directMode=false;step=1;status.textContent=t().retry}}catch{directMode=false;step=1;status.textContent=t().retry}finally{busy=false;draw()}}
function setShareLabel(button,label,kind){
 if(button.dataset.shareLabel===label)return;
 button.dataset.shareLabel=label;
 const graphic=kind==='copy'?'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>':'<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17h2M12 7v6m-3-3h6"/>';
 button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+graphic+'</svg>';
 const span=el('span');span.textContent=label;button.append(span);
}
async function copyLink(){
 syncInstallName();
 const url=appUrl;
 menu.dataset.selected='copy';copyStatus.textContent='';delete copyStatus.dataset.result;
 try{await navigator.clipboard.writeText(url);copyStatus.dataset.result='success';copyStatus.textContent=t().copied}
 catch{copyStatus.dataset.result='error';copyStatus.textContent=t().manual+' '+url}
 if(menuOpen)draw();
 return {ok:copyStatus.dataset.result==='success',url,text:copyStatus.textContent};
}
window.addEventListener('beforeinstallprompt',e=>{if(ios)return;e.preventDefault();pending=e;if(step===1&&device==='android'&&!standalone())directMode=true;draw()});window.addEventListener('appinstalled',()=>{pending=null;if(step&&device==='android')step=total();draw()});window.addEventListener('pageshow',e=>{if(e.persisted&&lang&&!choosing&&!manualGuide)start(true);else draw()});window.addEventListener('focus',syncInstallName);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')syncInstallName()});window.addEventListener('resize',draw);window.addEventListener('goldy:languagechange',draw);matchMedia('(display-mode: standalone)').addEventListener?.('change',()=>{if(standalone()){directMode=false;if(!manualGuide)step=0;}draw()});
window.GoldyOnboarding={...(inlineProfile?{profile:{getThemes:()=>mktPalettes.map(p=>p.slice()),getTheme:()=>mktColor[0],getLanguage:()=>lang,getShareUrl:()=>appUrl,copyLink,mountInstall:mountInlineInstall,unmountInstall:()=>{if(inlineHost){unmountInlineInstall(false);draw()}}}}:{}),refresh:draw,openGuide:()=>start(false),chooseLanguage:showLanguage,setLanguage:choose,openTheme:()=>mktOpen('settings'),openAccount:()=>mktOpen('account'),setTheme:id=>{const p=mktPalettes.find(x=>x[0]===id);if(!p||p===mktColor)return; mktPalette(p);draw()}};
// Follow actual business rerenders without reopening an already dismissed guide.
let refreshQueued=false;
const syncExternal=()=>{if(refreshQueued)return;refreshQueued=true;requestAnimationFrame(()=>{refreshQueued=false;const root=document.querySelector(script.dataset.contentRoot||'#app');attach();drawVersion(root);syncInert(!inlineHost&&!panel.hidden,root);if(adapter.afterRender)adapter.afterRender(lang);if(adapter.canOpenAccount)account.disabled=!adapter.canOpenAccount();if(adapter.canOpenSettings)settings.disabled=!adapter.canOpenSettings();});};
new MutationObserver(syncExternal).observe(document.body,{childList:true,subtree:true});

// Restore previously confirmed language across app boundaries without overwriting an app's own preference.
function restoreSharedLanguage(){
 if(lang){if(!valid(read(sharedLanguageKey)))write(sharedLanguageKey,lang);return}
 let inherited=read(sharedLanguageKey);if(!valid(inherited)){for(const entry of Object.values(window.GoldyBrandRegistry?.apps||{})){const k=entry.languageKey;if(k&&read(k+'.explicit-choice')==='1'&&valid(read(k))){inherited=read(k);break}}}
 if(valid(inherited)){lang=inherited;write(key,lang);write(confirmed,'1');write(sharedLanguageKey,lang)}
}
async function bootGuide(){
 restoreSharedLanguage();
 let resume=false;try{resume=sessionStorage.getItem(`goldy.${app}.resume-shared-account`)==='1';sessionStorage.removeItem(`goldy.${app}.resume-shared-account`)}catch{}
 if(lang)adapter.restore?.(lang);draw();

 let s;try{s=accountEnabled?await window.GoldyAccount?.whenReady?.():{ready:true,user:null}}catch{}
 if(accountEnabled&&s?.ready&&s.user?.emailVerified&&lang){
  // Persist successful entry without forcing the verified user through a login confirmation.
  if(!choosing&&!step){write(mktDone,'1');draw()}
  if(resume){if(new URLSearchParams(location.search).has('account')){const u=new URL(location.href);u.searchParams.delete('account');history.replaceState(history.state,'',u)}return}
  if(mktAccountDeepLink())return; // explicit account management.
  return;
 }
 if(accountEnabled&&!s?.ready){draw();return}
 if(lang&&accountEnabled&&resume){mktOpen('account');return}
 if(mktAccountDeepLink())return;
 if(!lang||read(mktDone)!=='1'||mktLaunchHint){
  const needsLanguageGuide=!standalone()&&!(accountEnabled&&s?.user);
  const allowed=needsLanguageGuide&&await claimAutomatic();
  if(allowed&&!choosing&&!step){choosing=true;mktMode='first';if(!lang)document.body.classList.add('goldy-language-required');draw();return}
  if(!lang){lang=/^zh/i.test(navigator.language||'')?'zh':'en';adapter.restore?.(lang)}
  document.body.classList.remove('goldy-language-required');draw();
 }else if(!standalone())start(true);
 if(accountEnabled&&resume){mktOpen('account');return}
 if(mktAccountDeepLink())return;
 if(accountEnabled&&standalone()&&s?.ready&&!s.user&&!choosing&&!step)mktOpen('account');
}
bootGuide();
})();
