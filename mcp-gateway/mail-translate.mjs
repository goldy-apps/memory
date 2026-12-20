// Explicit opt-in only. No default external provider, no paid API provisioning.
export function translatorConfig(env){
 if(env.GOLDY_MAIL_TRANSLATION_ENABLED!=='true'||env.GOLDY_MAIL_TRANSLATION_NO_COST_CONFIRMED!=='true')return null;
 try{const url=new URL(env.GOLDY_MAIL_TRANSLATION_URL);if(url.protocol!=='https:'||url.username||url.password||url.hash||url.search)return null;return {url:url.href,key:env.GOLDY_MAIL_TRANSLATION_KEY||''}}catch{return null}
}
export function createTranslator({config,verify,limit,fetcher=fetch}){
 return async(bearer,input)=>{
  const uid=await verify(bearer);if(!uid)return {status:401,body:{error:'account_required'}};
  const {consent,source,target,texts}=input||{};
  if(consent!==true||!['zh','en'].includes(source)||!['zh','en'].includes(target)||source===target||!Array.isArray(texts)||texts.length<1||texts.length>100||texts.some(x=>typeof x!=='string'||!x.trim())||texts.join('').length>16000)return {status:400,body:{error:'invalid_translation_request'}};
  if(!config)return {status:503,body:{error:'translation_not_configured'}};
  if(!await limit(uid))return {status:429,body:{error:'retry_later'}};
  // LibreTranslate-compatible private endpoint chosen and reviewed by DOT; no logs/cache on gateway.
  try{
   const r=await fetcher(config.url,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},body:JSON.stringify({q:texts,source,target,format:'text',...(config.key?{api_key:config.key}:{})}),signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error();const d=await r.json(),out=d.translatedText;
   if(!Array.isArray(out)||out.length!==texts.length||out.some(x=>typeof x!=='string'||x.length>64000))throw Error();
   return {status:200,body:{texts:out}};
  }catch{return {status:503,body:{error:'translation_unavailable'}}}
 };
}
