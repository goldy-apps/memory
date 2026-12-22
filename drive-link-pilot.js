// Unlisted pilot entry, not added to the user-facing app. No memory writes.
// Uses the existing Goldy Account component, not a duplicate account system.
(()=>{
 'use strict';
 const origin='https://goldy-apps-mcp.onrender.com';
 const box=document.getElementById('account'),status=document.getElementById('status');
 if(!window.GoldyAccount){status.textContent='统一账号组件尚未加载。';return}
 const node=(tag,cls='',text='')=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el};
 const link=(text,fn,cls)=>{const b=node('button',cls,text);b.type='button';b.onclick=fn;return b};
 const field=(label,secret)=>{const e=node('label','mkt-field');e.append(node('span','',label));const input=node('input');input.type=secret?'password':'text';e.append(input);return e};
 const show=mode=>box.replaceChildren(window.GoldyAccount.mount({mode,lang:'zh',tr:(z)=>z,node,link,field,go:m=>show(m==='back'?'account':m),finish:confirm}));
 async function request(user,action){
  if(!user?.emailVerified||window.GoldyAccount.state()?.uid!==user.uid)throw Error('请重新登录正确的 Goldy Account。');
  const token=await user.getIdToken(true);
  if(!token||window.GoldyAccount.state()?.uid!==user.uid)throw Error('账号已变更，请重新登录。');
  const r=await fetch(origin+'/drive/oauth/'+action,{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:'{}',cache:'no-store',credentials:'omit',redirect:'error',signal:AbortSignal.timeout(30000)});
  if(window.GoldyAccount.state()?.uid!==user.uid)throw Error('账号已变更，请返回原账号。');
  if(r.status===401)throw Error('此账号未获本次私有联测权限。');
  if(!r.ok)throw Error('后台尚未准备好（'+r.status+'），请稍后重试。');
  return r.json();
 }
 function confirm(){
  const u=window.GoldyAccount.state();
  if(!u?.emailVerified){show('account');return}
  box.replaceChildren(node('p','','当前登录账号：'+(u.email||'已验证账号')));
  box.append(node('p','','此页面仅供后台授权联测。授权本应用使用的指定文件，不会新建或修改便签、文档、提醒。'));
  let busy=false;
  const check=link('检查后台授权状态',async()=>{
   if(busy)return;busy=true;check.disabled=true;status.textContent='正在检查…';
   try{const x=await request(u,'status');status.textContent=x.status==='active'?'已保存安全授权；仍需真实接口读写联测。':x.status==='revoked'?'已撤销或已过期授权。':x.status==='pending'?'Google 授权已安全暂存，文件夹待核实。不用重新授权；稍后点击检查状态。':'尚未绑定后台授权。'}
   catch(e){status.textContent=e.message||'检查未完成。'}finally{busy=false;check.disabled=false}
  },'mkt-secondary');
  const connect=link('继续 Google Drive 授权',async()=>{
   if(busy)return;
   const popup=window.open('about:blank','goldy-drive-authorization','popup,width=480,height=680');
   if(!popup){status.textContent='请允许授权窗口后重试。';return}
   busy=true;connect.disabled=true;status.textContent='正在打开 Google Drive 授权页…';
   try{
    const x=await request(u,'start'),url=new URL(x.authorization_url);
    if(url.origin!=='https://accounts.google.com'||url.pathname!=='/o/oauth2/v2/auth'||url.searchParams.get('scope')!=='https://www.googleapis.com/auth/drive.file'||url.searchParams.get('redirect_uri')!==origin+'/drive/oauth/callback')throw Error('授权地址不符合本次范围。');
    popup.location.replace(url.href);
    status.textContent='请在 Google 窗口确认授权，完成后返回本页检查状态。';
   }catch(e){popup.close();status.textContent=e.message||'授权未完成。'}finally{busy=false;connect.disabled=false}
  },'mkt-primary');
  box.append(connect,check,link('返回账号',()=>show('account'),'mkt-secondary'));
 }
 window.GoldyAccount.whenReady().then(()=>window.GoldyAccount.state()?.emailVerified?confirm():show('account')).catch(()=>show('account'));
})();
