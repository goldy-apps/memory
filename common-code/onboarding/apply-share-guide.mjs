/* GA-SHARE / GA-INSTALL targeted source migration; based on current Period and Marketing actual code.
 * Run: node apply-share-guide.mjs path/to/goldy-header.js
 * Refuses unexpected old code, so never replaces an entire application's header or business logic.
 */
import {readFileSync,writeFileSync} from 'node:fs';
const pairs=[
  [
    "let device=ios?'ios':'android',directMode=false;",
    "let device=ios?'ios':'android',directMode=false,manualGuide=false;"
  ],
  [
    "menu.append(menuClose,menuTitle,copy,install,copyStatus);",
    "menu.append(menuClose,menuTitle,copy,copyStatus,install);"
  ],
  [
    "copyStatus.textContent='';draw()",
    "copyStatus.textContent='';delete copyStatus.dataset.result;delete menu.dataset.selected;draw()"
  ],
  [
    "install.hidden=standalone();",
    "install.hidden=false;"
  ],
  [
    "panel.hidden=!choosing&&(!lang||!step||standalone());",
    "panel.hidden=!choosing&&(!lang||!step||(standalone()&&!manualGuide));"
  ],
  [
    "if(!choosing&&step&&!standalone()){renderGuide()}",
    "if(!choosing&&step&&(!standalone()||manualGuide)){renderGuide()}"
  ],
  [
    "if(menuOpen){const r=share.getBoundingClientRect();menu.style.top=Math.max(8,r.bottom+8)+'px';menu.style.right=Math.max(8,innerWidth-r.right)+'px';}",
    "if(menuOpen){const r=host.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight,vw=document.documentElement.clientWidth,vh=window.innerHeight;const left=Math.max(8,Math.min(r.left+8,vw-w-8));const below=r.bottom+6,above=r.top-h-6;const top=below+h<=vh-8?below:above>=8?above:Math.max(8,vh-h-8);menu.style.left=left+'px';menu.style.right='auto';menu.style.top=top+'px';}"
  ],
  [
    "function start(first){if(standalone()){step=0;draw();return}menuOpen=false;device=ios?'ios':'android';directMode=device==='android'&&!!pending;step=1;status.textContent='';draw()}",
    "function start(first){manualGuide=first===false;menuOpen=false;if(standalone()&&!manualGuide){step=0;draw();return}device=ios?'ios':'android';directMode=device==='android'&&!!pending&&!standalone();step=1;status.textContent='';draw()}"
  ],
  [
    "function finish(){step=0;draw()}",
    "function finish(){step=0;manualGuide=false;draw()}"
  ],
  [
    "directMode=v==='android'&&!!pending&&!ios;",
    "directMode=v==='android'&&!!pending&&!ios&&!standalone();"
  ],
  [
    "if(step===1&&device==='android')directMode=true;",
    "if(step===1&&device==='android'&&!standalone())directMode=true;"
  ],
  [
    "if(standalone())step=0;draw()",
    "if(standalone()){directMode=false;if(!manualGuide)step=0;}draw()"
  ],
  [
    "if(e.persisted&&lang&&!choosing)start(true);else draw()",
    "if(e.persisted&&lang&&!choosing&&!manualGuide)start(true);else draw()"
  ],
  [
    "copy.textContent=s.copy;install.textContent=s.install;",
    "setShareLabel(copy,s.copy,'copy');setShareLabel(install,s.install,'install');"
  ],
  [
    "install=btn('goldy-menu-install','',()=>{menuOpen=false;start(false)})",
    "install=btn('goldy-menu-install','',()=>{menu.dataset.selected='install';menuOpen=false;start(false)})"
  ],
  [
    "async function copyLink(){const url=`https://goldy-apps.github.io/${app}/`;try{await navigator.clipboard.writeText(url);copyStatus.textContent=t().copied}catch{copyStatus.textContent=t().manual+' '+url}}",
    "function setShareLabel(button,label,kind){\n if(button.dataset.shareLabel===label)return;\n button.dataset.shareLabel=label;\n const graphic=kind==='copy'?'<rect x=\"8\" y=\"8\" width=\"12\" height=\"12\" rx=\"2\"/><path d=\"M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2\"/>':'<rect x=\"7\" y=\"3\" width=\"10\" height=\"18\" rx=\"2\"/><path d=\"M11 17h2M12 7v6m-3-3h6\"/>';\n button.innerHTML='<svg aria-hidden=\"true\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\">'+graphic+'</svg>';\n const span=el('span');span.textContent=label;button.append(span);\n}\nasync function copyLink(){\n const url=`https://goldy-apps.github.io/${app}/`;\n menu.dataset.selected='copy';copyStatus.textContent='';delete copyStatus.dataset.result;\n try{await navigator.clipboard.writeText(url);copyStatus.dataset.result='success';copyStatus.textContent=t().copied}\n catch{copyStatus.dataset.result='error';copyStatus.textContent=t().manual+' '+url}\n if(menuOpen)draw();\n}"
  ]
];
export function patchHeader(source){
 for(const [from,to] of pairs){
   if(source.split(from).length!==2)throw new Error('Expected exactly one match; inspect current source: '+from);
   source=source.replace(from,to);
 }
 return source;
}
if(process.argv[2]){
 const path=process.argv[2],source=readFileSync(path,'utf8'),updated=patchHeader(source);
 writeFileSync(path,updated,'utf8');
 console.log('GA-SHARE / GA-INSTALL patch applied to '+path);
}
