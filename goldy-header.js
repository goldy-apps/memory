/* Goldy Apps shared header: original icon, two rows, real device installation. */
(()=>{
'use strict';
const script=document.currentScript, app=script.dataset.app, brand=script.dataset.brand, logo=script.dataset.logo, theme=script.dataset.theme, key=script.dataset.languageKey||`goldy.${app}.interface-language`, confirmed=key+'.explicit-choice';
document.body.dataset.goldyHeaderTheme=theme;document.body.dataset.goldyHeaderApp=app;
const read=k=>{try{return localStorage.getItem(k)}catch{return null}},write=(k,v)=>{try{localStorage.setItem(k,v)}catch{}};
const valid=v=>v==='zh'||v==='en', adapter=window.GoldyOnboardingAdapter||{};
let lang=read(confirmed)==='1'&&valid(read(key))?read(key):null, step=0, menuOpen=false,pending=null,busy=false,choosing=!lang;
const standalone=()=>navigator.standalone===true||matchMedia('(display-mode: standalone)').matches||matchMedia('(display-mode: fullscreen)').matches;
const ios=/iPad|iPhone|iPod/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const strings={zh:{share:'分享与安装',copy:'复制链接',install:'添加到主屏幕',how:'安装指引',close:'关闭',first:'第一步 · 添加到主屏幕',native:'在浏览器中打开共享菜单：',more:'如未看到「添加到主屏幕」，点「查看更多」或向下滚动。选择「添加到主屏幕」，再点「添加」。',other:'打开浏览器菜单，选择「安装应用」或「添加到主屏幕」，按系统提示确认。若没有该选项，再使用支持安装的浏览器。',next:'下一步',second:'第二步 · 以后从这里进入',again:'以后点击上方的分享箭头，就可以复制链接，或再次查看添加到主屏幕的方法。',done:'知道了',copied:'链接已复制',manual:'请长按复制以下网址：',retry:'尚未确认安装，请使用浏览器菜单或稍后重试。',ready:'点击下方按钮，打开系统安装确认窗口。',error:'语言保存失败，请重试。',skip:'暂不安装，下一步'},en:{share:'Share & install',copy:'Copy link',install:'Add to Home Screen',how:'Installation guide',close:'Close',first:'Step 1 · Add to Home Screen',native:'Open the browser’s Share menu:',more:'If Add to Home Screen is hidden, tap More or scroll down. Choose Add to Home Screen, then Add.',other:'Open the browser menu, choose Install app or Add to Home Screen, and confirm. Switch browsers only if the option is unavailable.',next:'Next',second:'Step 2 · Find this again',again:'Use the share arrow above anytime to copy the link or reopen the installation guide.',done:'Got it',copied:'Link copied',manual:'Press and hold to copy this address:',retry:'Installation was not confirmed. Use the browser menu or try again later.',ready:'Tap below to open the system installation prompt.',error:'Could not save language. Try again.',skip:'Skip installation, next'}};
const t=()=>strings[lang||'en'];
const icon='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-4 4 4-4 4 4M7 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-2"/></svg>';
const gear='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m10 2-.6 3-2 .9-2.7-1.5L2.5 8l2.1 2.2v2.6L2.5 15l2.2 3.6 2.7-1.5 2 .9.6 3h4l.6-3 2-.9 2.7 1.5 2.2-3.6-2.1-2.2v-2.6L21.5 8l-2.2-3.6-2.7 1.5-2-.9L14 2Z"/></svg>';
const el=(tag,id)=>{const x=document.createElement(tag);if(id)x.id=id;return x},btn=(id,label,fn)=>{const x=el('button',id);x.type='button';x.textContent=label;x.onclick=fn;return x};
const release=script.dataset.version,versionFooter=el('footer','goldy-release-version');
function drawVersion(root){if(!root||!release)return;const labelText=(lang==='zh'?'版本号：':'Version: ')+brand+' '+release;if(versionFooter.textContent!==labelText)versionFooter.textContent=labelText;if(versionFooter.parentNode!==root||root.lastElementChild!==versionFooter)root.append(versionFooter);}
const host=el('div','goldy-onboarding');host.className='goldy-header-controls';const top=el('div');top.className='goldy-header-row';const picture=el('img');picture.src=logo;picture.alt='';picture.className='goldy-header-logo';const name=el('span');name.className='goldy-header-brand';name.textContent=brand;const actions=el('div');actions.className='goldy-header-icons';const languages=el('div');languages.className='goldy-header-languages';const userIcon='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/></svg>';
const zh=btn('goldy-lang-zh','简体中文',()=>choose('zh')),en=btn('goldy-lang-en','English',()=>choose('en'));
const share=btn('goldy-header-share','',()=>{if(step)finish();menuOpen=!menuOpen;copyStatus.textContent='';delete copyStatus.dataset.result;delete menu.dataset.selected;draw()});share.innerHTML=icon;
const settings=btn('goldy-header-settings','',()=>{});settings.innerHTML=gear;
// Directly open the existing settings dialog via the narrow public adapter hook.
settings.onclick=()=>{menuOpen=false;draw();adapter.openSettings?.()};
const account=btn('goldy-header-account','',()=>{menuOpen=false;draw();adapter.openAccount?.()});account.innerHTML=userIcon;account.disabled=true;actions.append(share,account,settings);top.append(picture,name,actions);languages.append(zh,en);host.append(top,languages);
const menu=el('section','goldy-share-menu'),menuTitle=el('strong'),menuClose=btn('goldy-share-close','×',()=>{menuOpen=false;draw()}),copy=btn('goldy-copy-link','',copyLink),install=btn('goldy-menu-install','',()=>{menu.dataset.selected='install';menuOpen=false;start(false)}),copyStatus=el('p','goldy-copy-status');copyStatus.setAttribute('role','status');menu.append(menuClose,menuTitle,copy,copyStatus,install);document.body.append(menu);
const backdrop=el('div','goldy-guide-backdrop');backdrop.hidden=true;backdrop.setAttribute('aria-hidden','true');document.body.append(backdrop);const panel=el('section','goldy-coachmark');panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-labelledby','goldy-guide-title');
const close=btn('goldy-coach-close','×',finish),title=el('h2','goldy-guide-title'),intro=el('p','goldy-guide-intro'),devices=el('div','goldy-guide-devices'),progress=el('div','goldy-guide-progress'),counter=el('p','goldy-guide-count'),help=el('h3','goldy-guide-help'),visual=el('div','goldy-guide-visual'),hint=el('p','goldy-guide-hint'),native=btn('goldy-native-install','',requestInstall),nav=el('div','goldy-guide-nav'),prev=btn('goldy-coach-prev','',()=>{step=Math.max(1,step-1);status.textContent='';draw()}),next=btn('goldy-coach-next','',()=>{if(step>=total())finish();else{step++;status.textContent='';draw()}}),status=el('p','goldy-coach-status');status.setAttribute('role','status');
let device=ios?'ios':'android',directMode=false,manualGuide=false;
const appleBtn=btn('goldy-guide-ios','',()=>switchDevice('ios')),androidBtn=btn('goldy-guide-android','',()=>switchDevice('android'));devices.append(appleBtn,androidBtn);nav.append(prev,next);const guideBody=el('div','goldy-guide-body');guideBody.append(title,intro,devices,progress,counter,help,visual,hint,native,status);const guideHeader=el('div','goldy-guide-heading-row'),guideHeading=el('h2','goldy-guide-heading');guideHeader.append(guideHeading,close);panel.append(guideHeader,guideBody,nav);document.body.append(panel);
function switchDevice(v){device=v;step=1;directMode=v==='android'&&!!pending&&!ios&&!standalone();status.textContent='';draw()}
function total(){return device==='ios'?6:directMode?3:4}
const svg=(body,view='0 0 24 24')=>`<svg viewBox="${view}" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const plus=svg('<rect x="3" y="3" width="18" height="18" rx="4"/><path d="M12 7v10M7 12h10"/>'),menuIcon=svg('<path d="M5 7h14M5 12h10M5 17h14"/>'),dots=svg('<circle cx="12" cy="5" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="12" cy="19" r="1"/>');
const label=(zh,en)=>lang==='zh'?zh:en;
const appUrl=script.dataset.url||`https://goldy-apps.github.io/${app}/`;
const originalInstallName=document.querySelector('meta[name="apple-mobile-web-app-title"]')?.content||document.title||brand;
const localizedInstall=app==='memory';
const installName=()=>localizedInstall?(lang==='zh'?'金耀魔法记忆':'Goldy Magic Memory'):originalInstallName;
function syncInstallName(){if(!localizedInstall)return;const n=installName(),m=document.querySelector('meta[name="apple-mobile-web-app-title"]'),a=document.querySelector('meta[name="application-name"]'),link=document.querySelector('link[rel="manifest"]');if(m&&m.content!==n)m.content=n;if(a&&a.content!==n)a.content=n;if(document.title!==n)document.title=n;const href=(lang==='zh'?'manifest-zh.webmanifest':'manifest.webmanifest')+'?v='+release;if(link&&link.getAttribute('href')!==href){pending=null;directMode=false;link.setAttribute('href',href)}}
function visualRow(mark,text){const row=el('div');row.className='goldy-guide-highlight goldy-guide-row';row.innerHTML=mark;const span=el('span');span.textContent=text;row.append(span);visual.append(row)}
function toolbar(){const bar=el('div');bar.className='goldy-guide-toolbar';bar.innerHTML=`<span class="goldy-guide-round">${svg('<path d="m14 6-6 6 6 6"/>')}</span><span class="goldy-guide-address"><span class="goldy-guide-highlight">${device==='ios'?menuIcon:dots}</span><span class="goldy-guide-domain"></span>${svg('<path d="M19 8a8 8 0 1 0 1 7M19 3v5h-5"/>')}</span><span class="goldy-guide-round">${svg('<rect x="3" y="3" width="13" height="13" rx="2"/><rect x="8" y="8" width="13" height="13" rx="2" fill="white"/>')}</span>`;bar.querySelector('.goldy-guide-domain').textContent=new URL(appUrl).host;visual.append(bar)}
function moreChoices(){const grid=el('div');grid.className='goldy-guide-more';const data=[[svg('<rect x="8" y="7" width="12" height="14" rx="2"/><path d="M15 7V3H4v14h4"/>'),label('拷贝','Copy')],[svg('<path d="M6 3h12v18l-6-5-6 5z"/>'),label('添加到“书签”','Add Bookmark')],[svg('<circle cx="6" cy="12" r="4"/><circle cx="18" cy="12" r="4"/><path d="M10 12h4"/>'),label('添加到阅读列表','Add to Reading List')],[svg('<path d="m6 9 6 6 6-6"/>'),label('查看更多','More')]];data.forEach(([mark,text],i)=>{const item=el('div');item.className=i===3?'goldy-guide-highlight':'';const circle=el('span');circle.className='goldy-guide-round';circle.innerHTML=mark;const caption=el('span');caption.textContent=text;item.append(circle,caption);grid.append(item)});visual.append(grid)}
function confirmView(){const card=el('div');card.className='goldy-guide-confirm';const head=el('div');head.className='goldy-guide-confirm-head';const x=el('span');x.className='goldy-guide-round';x.textContent='×';const name=el('b');name.textContent=t().install;const add=el('span');add.className='goldy-guide-add';add.textContent=label('添加','Add');const addFrame=el('span');addFrame.className='goldy-guide-add-frame';addFrame.append(add);head.append(x,name,addFrame);const appInfo=el('div');appInfo.className='goldy-guide-app-info';const img=el('img');img.src=logo;img.alt='';const txt=el('div');const n=el('div');n.textContent=installName();const u=el('small');u.textContent=appUrl;txt.append(n,u);appInfo.append(img,txt);const toggle=el('div');toggle.className='goldy-guide-toggle';const cap=el('span');cap.textContent=label('作为网页 App 打开','Open as Web App');const sw=el('span');sw.className='goldy-guide-switch';sw.setAttribute('aria-label',label('开启','On'));toggle.append(cap,sw);const note=el('p');note.textContent=label('将在主屏幕添加图标，以便你快速访问此网站。','An icon will be added to your Home Screen for quick access.');card.append(head,appInfo,toggle,note);visual.append(card)}
function lastView(){const sample=host.cloneNode(true);sample.id='goldy-guide-header-sample';sample.removeAttribute('hidden');sample.setAttribute('aria-hidden','true');sample.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));const buttons=sample.querySelectorAll('button');buttons.forEach(x=>{x.disabled=true;x.tabIndex=-1});buttons[0]?.classList.add('goldy-guide-highlight');visual.append(sample);const sub=el('div');sub.className='goldy-guide-permanent';const h=el('strong');h.textContent=t().share;const cp=el('div');cp.textContent=t().copy;const item=el('div');item.className='goldy-guide-row goldy-guide-highlight';item.innerHTML=plus;const text=el('span');text.textContent=t().install;item.append(text);sub.append(h,cp,item);visual.append(sub)}
function renderGuide(){const s=t(),cn=lang==='zh',n=total();step=Math.min(step,n);devices.hidden=step!==1;title.textContent=label('如何把我添加到主屏幕','How to add me to your Home Screen');intro.textContent=label('请先完整查看指引，再操作。','Please read the full guide before you begin.');appleBtn.textContent=label('苹果手机','iPhone');androidBtn.textContent=label('安卓手机','Android');appleBtn.setAttribute('aria-pressed',String(device==='ios'));androidBtn.setAttribute('aria-pressed',String(device==='android'));progress.replaceChildren();for(let i=1;i<=n;i++){let segment=el('span');if(i<=step)segment.className='active';progress.append(segment)}counter.textContent=cn?`第 ${step} 步，共 ${n} 步`:`Step ${step} of ${n}`;visual.replaceChildren();hint.textContent='';native.hidden=true;prev.textContent=label('上一步','Previous');prev.disabled=step===1||busy;next.textContent=step===n?label('完成','Done'):s.next;next.disabled=busy;native.textContent=s.install;native.disabled=busy;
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
const mktPalettes=[['classic','经典','Classic','#FFFFFF','#333333','#BDBDBD','#F5F6F7','#E5E7EB'],['gold','月光暖金','Moonlight Gold','#E4AC53','#805216','#D7B579','#FFF5DD','#F0CF8A'],['pink','流金珠光粉','Pearl Pink','#E8A4C0','#934C6C','#E6B8CD','#FFF4F6','#F3CBDC'],['green','流金翡翠绿','Emerald Green','#85BF9B','#286745','#9CC8A5','#F3FFF2','#C5E5C5'],['blue','冰蓝琉璃','Crystal Blue','#9DBCE5','#33568D','#B0C8E3','#F2F7FF','#C6DDF5'],['purple','紫晶流光','Amethyst','#B79AD9','#654280','#CBB1E2','#FAF4FF','#DCC5EF'],['sapphire','深蓝星光','Sapphire Blue','#7298CD','#264D89','#8DAED9','#EDF6FF','#A8BDE8']];
const mkt=app==='memory',mktKey='goldy.memory.theme',mktDone='goldy.memory.first-guide';let mktMode='first',mktColor=mktPalettes.find(p=>p[0]===read(mktKey))||mktPalettes[1];
const mktTr=(z,e)=>lang==='en'?e:z;
function mktPalette(p){mktColor=p;document.body.dataset.marketingPalette=p[0];document.body.dataset.goldyActiveTheme=p[0];const r=document.documentElement.style,classic=p[0]==='classic',gradient=classic?'#fff':`linear-gradient(125deg,${p[3]},#fff 40%,${p[6]} 72%,${p[3]})`;const vals={'--gh-ink':p[4],'--gh-border':p[5],'--gh-soft':p[6],'--gh-selected':p[7],'--ga-ink':p[4],'--ga-edge':p[5],'--ga-soft':p[6],'--ga-light':p[6],'--ga-mid':p[7],'--ga-deep':p[3],'--ga-gradient':gradient,'--ga-selected':classic?'#e5e7eb':`linear-gradient(135deg,${p[6]},${p[7]},${p[6]})`,'--ga-action':'var(--ga-selected)','--ga-white':'#fff','--goldy-share-active':p[7]};for(const [k,v] of Object.entries(vals))r.setProperty(k,v);write(mktKey,p[0]);}
function mktBrand(root){if(!mkt||!root)return;document.body.dataset.marketingLang=lang||'zh';const n=root.querySelector('.goldy-header-brand');if(n){const value=mktTr('金耀魔法记忆','Goldy Magic Memory');if(n.textContent!==value)n.textContent=value;}}
function mktNode(tag,cls,txt){const x=el(tag);if(cls)x.className=cls;if(txt!=null)x.textContent=txt;return x}
function mktLink(txt,fn,cls='mkt-link'){const x=btn(null,txt,fn);x.className=cls;return x}
const mktBody=el('div','mkt-custom-body');mktBody.className='mkt-custom';
function mktThemeSection(){const x=mktNode('section','mkt-custom mkt-theme-section'),dots=mktNode('div','mkt-theme-dots');x.append(mktNode('h3','',mktTr('请定制您的主题色','Customize Your Theme')));for(const p of mktPalettes){if(mktMode==='first'&&p[0]==='classic')continue;const d=mktLink('',()=>{mktPalette(p);draw()},'mkt-theme-dot');d.setAttribute('aria-label',mktTr(p[1],p[2]));d.setAttribute('aria-pressed',String(p===mktColor));d.disabled=!lang;const s=mktNode('span','',p===mktColor?'✓':'');s.style.background=p[3];d.append(s);dots.append(d)}x.append(dots,mktNode('p','mkt-theme-name',mktTr(mktColor[1],mktColor[2])));const hint=mktNode('p','mkt-theme-hint');hint.append(document.createTextNode(mktTr('以后可随时在','Change your theme in')));hint.insertAdjacentHTML('beforeend',gear);hint.append(document.createTextNode(mktTr('设置中更换主题色','Settings anytime')));x.append(hint);return x}
function mktComplete(){
  if(!lang)return;
  write(mktDone,'1');
  choosing=false;
  mktMode='first';
  start(true);
}
function mktClose(){
  if(mktMode==='first'){mktComplete();return}
  choosing=false;
  mktMode='first';
  draw();
}
function mktRender(){
  mktBrand(host);
  mktBrand(languageSample);
  mktBrand(document.getElementById('goldy-guide-header-sample'));
  settings.setAttribute('aria-pressed',String(choosing&&mktMode==='settings'));
  panel.dataset.mktVisual=choosing?mktMode:'';
  if(!choosing)return;
  const first=mktMode==='first';
  guideHeading.textContent=first?(lang?mktTr('使用指引','User Guide'):'User Guide · 使用指引'):mktTr('设置','Settings');
  close.hidden=first;
  languageSample.hidden=!first;
  panel.style.setProperty('--mkt-ref-swatch',mktColor[3]);
  panel.style.setProperty('--mkt-ref-light',mktColor[6]);
  mktBody.replaceChildren(mktThemeSection());
  const next=mktLink(first?mktTr('继续使用 ›','Continue ›'):mktTr('完成','Done'),mktClose,'mkt-skip');
  next.disabled=!lang;
  mktBody.append(next);
}
if(mkt){
  languageTitles.remove();
  reminder.remove();
  chooser.append(mktBody);
  mktPalette(mktColor);
  settings.disabled=false;
  settings.onclick=()=>{mktMode='settings';choosing=true;menuOpen=false;step=0;draw()};
  close.onclick=()=>choosing?mktClose():finish();
}

function showLanguage(){if(mkt)mktMode='first';choosing=true;menuOpen=false;choiceStatus.textContent='';draw()}
function cancelLanguage(e){if(e.key==='Escape'&&choosing&&lang){if(mkt){mktClose();return}choosing=false;draw()}}
window.addEventListener('keydown',cancelLanguage);
function attach(){const anchor=document.querySelector('[data-goldy-header-anchor]');if(anchor&&host.parentNode!==anchor)anchor.append(host);if(!anchor)return;}
function fitMarketingBrand(root){const n=root?.querySelector('.goldy-header-brand');if(!n||!n.getClientRects().length)return;n.style.removeProperty('font-size');const a=n.clientWidth;if(a<=0)return;const range=document.createRange();range.selectNodeContents(n);const w=range.getBoundingClientRect().width;if(w>a){const size=parseFloat(getComputedStyle(n).fontSize);n.style.setProperty('font-size',(size*a/w*.99)+'px','important');}}
function fitGuideTitles(){fitMarketingBrand(languageSample);fitMarketingBrand(document.getElementById('goldy-guide-header-sample'));for(const x of [guideHeading,title,help,heading,subtitle]){if(!x.getClientRects().length)continue;x.style.fontSize='';const w=x.clientWidth;if(!w)continue;const size=parseFloat(getComputedStyle(x).fontSize);if(x.scrollWidth>w)x.style.fontSize=(size*w/x.scrollWidth*.98)+'px';}}
// Preserve each app's original inert state, including separate navigation and header siblings.
const inertBefore=new Map();
function syncInert(open,root){
 const targets=script.dataset.modalTargets?[...document.querySelectorAll(script.dataset.modalTargets)]:root?[root]:[];
 if(open){for(const target of targets){if(target.contains(panel)||target.contains(backdrop)||target===menu)continue;if(!inertBefore.has(target))inertBefore.set(target,target.inert);target.inert=true;}}
 else{for(const [target,old] of inertBefore)target.inert=old;inertBefore.clear();}
}
function draw(){syncInstallName();const root=document.querySelector(script.dataset.contentRoot||'#app');host.hidden=false;if(mkt)mktBrand(host);attach();drawVersion(root);const s=t();if(adapter.canOpenAccount)account.disabled=!adapter.canOpenAccount();if(adapter.canOpenSettings)settings.disabled=!adapter.canOpenSettings();zh.disabled=lang==='zh';en.disabled=lang==='en';zh.setAttribute('aria-pressed',String(lang==='zh'));en.setAttribute('aria-pressed',String(lang==='en'));share.setAttribute('aria-label',s.share);share.setAttribute('aria-expanded',String(menuOpen));settings.setAttribute('aria-label',lang==='zh'?(settings.disabled?'设置尚未开放':'设置'):(settings.disabled?'Settings unavailable':'Settings'));account.setAttribute('aria-label',lang==='zh'?(account.disabled?'账号登录尚未开放':'账号登录'):(account.disabled?'Account login unavailable':'Account login'));account.title=account.getAttribute('aria-label');settings.title=settings.getAttribute('aria-label');menu.hidden=!lang||!menuOpen;menuTitle.textContent=s.share;menuClose.setAttribute('aria-label',s.close);setShareLabel(copy,s.copy,'copy');setShareLabel(install,s.install,'install');install.title=pending?s.install:s.how;install.hidden=false;panel.hidden=!choosing&&(!lang||!step||(standalone()&&!manualGuide));backdrop.hidden=panel.hidden;syncInert(!panel.hidden,root);document.body.classList.toggle('goldy-guide-open',!panel.hidden);chooser.hidden=!choosing;guideBody.hidden=choosing;nav.hidden=choosing;panel.dataset.stage=choosing?'language':'guide';guideHeading.textContent=choosing&&!lang?'User Guide · 使用指引':label('使用指引','User Guide');close.hidden=choosing;panel.setAttribute('aria-labelledby','goldy-guide-heading');languageButtons.forEach((x,i)=>x.setAttribute('aria-pressed',String(lang===(i===0?'zh':'en'))));if(!choosing&&step&&(!standalone()||manualGuide)){renderGuide()}panel.dataset.step=String(step);if(mkt)mktRender();fitGuideTitles();close.setAttribute('aria-label',s.close);if(menuOpen){const r=host.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight,vw=document.documentElement.clientWidth,vh=window.innerHeight;const left=Math.max(8,Math.min(r.left+8,vw-w-8));const below=r.bottom+6,above=r.top-h-6;const top=below+h<=vh-8?below:above>=8?above:Math.max(8,vh-h-8);menu.style.left=left+'px';menu.style.right='auto';menu.style.top=top+'px';}}
function start(first){manualGuide=first===false;menuOpen=false;if(standalone()&&!manualGuide){step=0;draw();return}device=ios?'ios':'android';directMode=device==='android'&&!!pending&&!standalone();step=1;status.textContent='';draw()}
function finish(){step=0;manualGuide=false;draw()}
function choose(v){try{if(adapter.set?.(v)===false)throw Error()}catch{choiceStatus.textContent=strings[v].error;return}const first=!lang;lang=v;write(key,v);write(confirmed,'1');adapter.afterSet?.(v);adapter.afterRender?.(v);document.body.classList.remove('goldy-language-required');if(mkt&&choosing){draw();return}choosing=false;draw();if(first)start(true)}
async function requestInstall(){if(busy||!pending||standalone()||ios||device!=='android')return;const e=pending;pending=null;busy=true;draw();try{await e.prompt();const r=await e.userChoice;if(r?.outcome==='accepted'){step=total()}else{directMode=false;step=1;status.textContent=t().retry}}catch{directMode=false;step=1;status.textContent=t().retry}finally{busy=false;draw()}}
function setShareLabel(button,label,kind){
 if(button.dataset.shareLabel===label)return;
 button.dataset.shareLabel=label;
 const graphic=kind==='copy'?'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>':'<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17h2M12 7v6m-3-3h6"/>';
 button.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">'+graphic+'</svg>';
 const span=el('span');span.textContent=label;button.append(span);
}
async function copyLink(){
 const url=`https://goldy-apps.github.io/${app}/`;
 menu.dataset.selected='copy';copyStatus.textContent='';delete copyStatus.dataset.result;
 try{await navigator.clipboard.writeText(url);copyStatus.dataset.result='success';copyStatus.textContent=t().copied}
 catch{copyStatus.dataset.result='error';copyStatus.textContent=t().manual+' '+url}
 if(menuOpen)draw();
}
window.addEventListener('beforeinstallprompt',e=>{if(ios)return;e.preventDefault();pending=e;if(step===1&&device==='android'&&!standalone())directMode=true;draw()});window.addEventListener('appinstalled',()=>{pending=null;if(step&&device==='android')step=total();draw()});window.addEventListener('pageshow',e=>{if(e.persisted&&lang&&!choosing&&!manualGuide)start(true);else draw()});window.addEventListener('resize',()=>{if(mkt&&choosing){fitGuideTitles();}else draw();});window.addEventListener('goldy:languagechange',draw);matchMedia('(display-mode: standalone)').addEventListener?.('change',()=>{if(standalone()){directMode=false;if(!manualGuide)step=0;}draw()});
window.GoldyOnboarding={refresh:draw,openGuide:()=>start(false),chooseLanguage:showLanguage,setLanguage:choose};
// Follow actual business rerenders without reopening an already dismissed guide.
let refreshQueued=false;
const syncExternal=()=>{if(refreshQueued)return;refreshQueued=true;requestAnimationFrame(()=>{refreshQueued=false;const root=document.querySelector(script.dataset.contentRoot||'#app');attach();drawVersion(root);syncInert(!panel.hidden,root);if(adapter.afterRender)adapter.afterRender(lang);if(adapter.canOpenAccount)account.disabled=!adapter.canOpenAccount();if(adapter.canOpenSettings)settings.disabled=!adapter.canOpenSettings();});};
new MutationObserver(syncExternal).observe(document.body,{childList:true,subtree:true});

if(!lang){document.body.classList.add('goldy-language-required');draw()}else{document.body.classList.remove('goldy-language-required');adapter.restore?.(lang);if(mkt&&read(mktDone)!=='1'){choosing=true;mktMode='first';draw()}else{draw();start(true)}}
})();

