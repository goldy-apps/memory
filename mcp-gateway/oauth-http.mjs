// Candidate HTTP adapter for the existing OAuth protocol and consent modules.
import {randomBytes} from 'node:crypto';
import {parseOAuthForm} from './oauth-protocol.mjs';
const bridge='https://goldy-apps.github.io/memory/oauth-connect.html';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const noCache={'Cache-Control':'no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const answer=(res,status,body,headers={})=>{res.writeHead(status,{...noCache,'Content-Type':'application/json; charset=utf-8',...headers});res.end(body===null?'':typeof body==='string'?body:JSON.stringify(body))};
const send=(res,r)=>answer(res,r.status,r.body,r.headers);
const invalid=res=>answer(res,400,{error:'invalid_request'});
async function form(req){
 let size=0;const chunks=[];
 for await(const chunk of req){const b=Buffer.from(chunk);size+=b.length;if(size>16384)throw Error('invalid_request');chunks.push(b)}
 return parseOAuthForm(new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(chunks)),req.headers['content-type']);
}
function unique(params){const out=Object.create(null);for(const [k,v] of params){if(Object.hasOwn(out,k))throw Error('invalid_request');out[k]=v}return out}
function cookie(raw){const matches=String(raw||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith('__Host-goldy-consent='));return matches.length===1?matches[0].slice('__Host-goldy-consent='.length):null}
const oauthPaths=new Set(['/.well-known/oauth-authorization-server','/.well-known/oauth-protected-resource','/.well-known/oauth-protected-resource/mcp','/oauth/authorize','/oauth/approve','/oauth/token','/oauth/revoke']);
export const isOAuthPath=path=>oauthPaths.has(path);
function page(input,session,nonce,channel){
 const fields={...input,consent_id:session.id,csrf:session.csrf,id_token:''};
 const allow=['client_id','redirect_uri','response_type','code_challenge_method','code_challenge','resource','scope','state','consent_id','csrf','id_token'];
 const controls=allow.map(k=>'<input type="hidden" name="'+k+'" value="'+esc(fields[k]||'')+'">').join('');
 return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Goldy Account 授权</title><body><main><h1>Goldy Account</h1><p>授权 ChatGPT 访问金耀魔法记忆。请在官网登录并确认授权。</p><button id="login" type="button">登录并确认授权</button><p id="status" role="status"></p><form id="approve" method="post" action="/oauth/approve">'+controls+'</form></main><script nonce="'+nonce+'">const channel='+JSON.stringify(channel)+',bridge='+JSON.stringify(bridge)+',origin=new URL(bridge).origin;let popup=null,sent=false;document.getElementById("login").onclick=()=>{if(sent)return;popup=window.open(bridge+"#channel="+encodeURIComponent(channel),"goldyOAuth_"+channel,"popup,width=460,height=680");if(!popup)document.getElementById("status").textContent="请允许打开授权窗口。"};window.addEventListener("message",e=>{if(sent||e.origin!==origin||e.source!==popup||e.data?.type!=="goldy-oauth-approved"||e.data.channel!==channel||typeof e.data.idToken!=="string"||e.data.idToken.length>10000||!e.data.idToken)return;sent=true;const f=document.getElementById("approve");f.elements.id_token.value=e.data.idToken;document.getElementById("login").disabled=true;f.submit()});</script></body></html>';
}
export function createOAuthHttp({protocol,consent,origin,verifyRevocationIdentity}){
 if(!protocol||!consent||new URL(origin).origin!==origin||!origin.startsWith('https://'))throw Error('OAuth configuration incomplete');
 return async(req,res)=>{
  let url;try{url=new URL(req.url,origin)}catch{return false}
  const path=url.pathname;if(!isOAuthPath(path))return false;
  const get=req.method==='GET',post=req.method==='POST';
  try{
   if(get&&path==='/.well-known/oauth-authorization-server'){send(res,protocol.authorizationMetadata());return true}
   if(get&&path.startsWith('/.well-known/oauth-protected-resource')){send(res,protocol.resourceMetadata());return true}
   if(get&&path==='/oauth/authorize'){
    const input=unique(url.searchParams),validated=protocol.validateRequest(input),session=await consent.begin(validated),nonce=randomBytes(18).toString('base64'),channel=randomBytes(32).toString('base64url');
    const redirectOrigin=new URL(validated.redirectUri).origin;
    answer(res,200,page(input,session,nonce,channel),{'Content-Type':'text/html; charset=utf-8','Set-Cookie':session.cookie,
      'Content-Security-Policy':"default-src 'none'; script-src 'nonce-"+nonce+"'; form-action 'self' "+redirectOrigin+"; frame-ancestors 'none'; base-uri 'none'",
      'Cross-Origin-Opener-Policy':'same-origin-allow-popups','X-Frame-Options':'DENY'});return true
   }
   if(post&&path==='/oauth/approve'){
    if(req.headers.origin!==origin){answer(res,403,{error:'access_denied'});return true}
    const input=await form(req);
    const r=await protocol.approve(input,{id:input.consent_id,csrf:input.csrf,browserSecret:cookie(req.headers.cookie),idToken:input.id_token,origin:req.headers.origin,approved:true});
    if(r.status===303)r.headers['Set-Cookie']='__Host-goldy-consent=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax';
    send(res,r);return true
   }
   if(post&&path==='/oauth/token'){const input=await form(req);send(res,await protocol.token(new URLSearchParams(input).toString(),'application/x-www-form-urlencoded'));return true}
   if(post&&path==='/oauth/revoke'){
    const input=await form(req);
    // Account-bound revocation remains locked unless a verified identity provider is injected.
    const uid=typeof verifyRevocationIdentity==='function'?await verifyRevocationIdentity(req,input):null;
    send(res,await protocol.revoke(new URLSearchParams(input).toString(),'application/x-www-form-urlencoded',uid));return true
   }
   answer(res,405,{error:'method_not_allowed'},{Allow:path.includes('/.well-known/')||path==='/oauth/authorize'?'GET':'POST'});return true
  }catch(e){if(!res.headersSent){if(e?.message==='invalid_request')invalid(res);else answer(res,503,{error:'temporarily_unavailable'})}return true}
 };
}
