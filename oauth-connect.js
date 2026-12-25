// Candidate bridge: use the official shared account UI without copying its login logic.
(()=>{'use strict';
 const gateway='https://goldy-apps-mcp.onrender.com',channel=new URLSearchParams(location.hash.slice(1)).get('channel');
 const box=document.getElementById('account'),status=document.getElementById('status');
 const opener=window.opener;
 const cancel=document.getElementById('cancel');
 cancel.onclick=()=>window.close();
 if(!opener||typeof channel!=='string'||!/^[A-Za-z0-9_-]{43}$/.test(channel)||!window.GoldyAccount){status.textContent='请从 Goldy Apps 授权入口打开此页面。';return}
 const node=(tag,cls='',text='')=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text)e.textContent=text;return e};
 const link=(text,fn,cls)=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
 const field=(label,secret)=>{const e=node('label','mkt-field');e.append(node('span','',label));const input=node('input');input.type=secret?'password':'text';e.append(input);return e};
 const show=mode=>{box.replaceChildren(window.GoldyAccount.mount({mode,lang:'zh',tr:(z)=>z,node,link,field,go:m=>show(m==='back'?'account':m),finish:confirm}));};
 function confirm(){
  const user=window.GoldyAccount.state();
  if(!user?.emailVerified){show('account');return}
  box.replaceChildren(node('p','','允许 ChatGPT 通过 Goldy Apps 访问您的 AI记忆便签、文档及提醒记录。授权不等于访问您的全部 Google Drive。'));
  let sending=false;
  const approve=link('确认授权',async()=>{
   if(sending)return;sending=true;approve.disabled=true;
   try{
    if(window.GoldyAccount.state()?.uid!==user.uid)throw Error('account changed');
    const token=await user.getIdToken(true);
    if(!token||window.GoldyAccount.state()?.uid!==user.uid)throw Error('account changed');
    opener.postMessage({type:'goldy-oauth-approved',channel,idToken:token},gateway);
    box.replaceChildren(node('p','','授权请求已交回 Goldy Apps，请返回原窗口确认结果。'));
    window.close();
   }catch{status.textContent='授权未完成，请重新登录后重试。';sending=false;approve.disabled=false}
  },'mkt-primary');
  box.append(approve,link('返回账号',()=>show('account'),'mkt-secondary'));
 }
 show('account');
})();
