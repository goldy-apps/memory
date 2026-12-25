// Explicit opt-in only. No default external provider, no paid API provisioning.
export const GOOGLE_MONTHLY_CHAR_CAP=400000;
const googleUrl='https://translation.googleapis.com/language/translate/v2';
const monthFormat=new Intl.DateTimeFormat('en-US',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit'});
export function billingMonth(now=new Date()){
 const parts=Object.fromEntries(monthFormat.formatToParts(now).map(x=>[x.type,x.value]));
 return parts.year+'-'+parts.month;
}
export function reserveTranslationChars(used,chars){
 if(!Number.isSafeInteger(used)||used<0||!Number.isSafeInteger(chars)||chars<1)return null;
 return used+chars<=GOOGLE_MONTHLY_CHAR_CAP?used+chars:null;
}
// Independent deployment attestation: a key, prior cloud consent or billing approval does not verify privacy.
export const PRIVATE_TRANSLATION_CONSENT='google-cloud-translation-no-training-v1';
export function translatorConfig(env){
 if(env.GOLDY_MAIL_TRANSLATION_PROVIDER!=='google'||env.GOLDY_MAIL_GOOGLE_TRANSLATION_PRIVACY_VERIFIED!=='true')return null;
 const key=String(env.GOLDY_MAIL_GOOGLE_TRANSLATION_API_KEY||'').trim();
 return env.GOLDY_MAIL_TRANSLATION_ENABLED==='true'&&env.GOLDY_MAIL_GOOGLE_BILLING_APPROVED==='true'&&/^[A-Za-z0-9_-]{20,100}$/.test(key)
  ?{provider:'google',url:googleUrl,key,privateDataVerified:true}:null;
}
export function createTranslator({config,verify,limit,fetcher=fetch}){
 return async(bearer,input)=>{
  const uid=await verify(bearer);if(!uid)return {status:401,body:{error:'account_required'}};
  const {consent,clicked,privateDataConsent,source,target,texts}=input||{};
  if(consent!==true||!['zh','en'].includes(source)||!['zh','en'].includes(target)||source===target||!Array.isArray(texts)||texts.length<1||texts.length>100||texts.some(x=>typeof x!=='string'||!x.trim())||texts.join('').length>16000)return {status:400,body:{error:'invalid_translation_request'}};
  if(!config||config.provider!=='google'||config.url!==googleUrl||config.privateDataVerified!==true)return {status:503,body:{error:'private_translation_not_verified'}};
  if(clicked!==true||privateDataConsent!==PRIVATE_TRANSLATION_CONSENT)return {status:400,body:{error:'private_translation_opt_in_required'}};
  const chars=texts.reduce((n,t)=>n+[...t].length,0);
  const allowed=await limit(uid,chars);
  if(allowed!==true)return {status:429,body:{error:allowed==='monthly'?'translation_monthly_limit':'retry_later'}};
  // Only the official Cloud Translation NMT endpoint with independently verified privacy and per-action consent. No arbitrary provider, no logs/cache on gateway.
  try{
   const toGoogleLang=lang=>lang==='zh'?'zh-CN':lang;
   const r=await fetcher(googleUrl,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json','X-Goog-Api-Key':config.key},body:JSON.stringify({q:texts,source:toGoogleLang(source),target:toGoogleLang(target),format:'text'}),signal:AbortSignal.timeout(20000)});
   if(!r.ok)throw Error();const d=await r.json(),out=d?.data?.translations?.map(item=>item?.translatedText);
   if(!Array.isArray(out)||out.length!==texts.length||out.some(x=>typeof x!=='string'||x.length>64000))throw Error();
   return {status:200,body:{texts:out}};
  }catch{return {status:503,body:{error:'translation_unavailable'}}}
 };
}
