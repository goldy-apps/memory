// Dedicated Drive web-client config, independent from Mail; never mix clients.
// Legacy generic credentials still work when valid and dedicated JSON is absent.
export const DRIVE_CALLBACK='https://goldy-apps-mcp.onrender.com/drive/oauth/callback';
const clientPattern=/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/;
export function inspectDriveClient(env){
 const dedicated=Object.hasOwn(env,'GOLDY_DRIVE_OAUTH_CLIENT_JSON');
 let id,secret;
 if(dedicated){
  try{
   const web=JSON.parse(String(env.GOLDY_DRIVE_OAUTH_CLIENT_JSON||'')).web;
   if(!web||typeof web!=='object')return {issue:'redirect_uri_mismatch'};
   id=String(web.client_id||'').trim();secret=String(web.client_secret||'').trim();
   // An original Google download may predate the newly registered callback.
   // The separately pinned public client ID and exact runtime redirect URI
   // allow that original credential pair to be reused without editing the file.
   const expected=String(env.GOLDY_DRIVE_OAUTH_CLIENT_ID||'').trim();
   if(expected){
    if(id!==expected||!clientPattern.test(expected))return {issue:'client_id_mismatch'};
    if(env.GOLDY_DRIVE_REDIRECT_URI!==DRIVE_CALLBACK)return {issue:'redirect_uri_mismatch'};
    let suffixes;try{suffixes=JSON.parse(String(env.GOLDY_DRIVE_REUSE_EXISTING_SECRET_SUFFIXES||''))}catch{}
    if(!Array.isArray(suffixes)||!suffixes.length||suffixes.some(x=>typeof x!=='string'||!/^[-_A-Za-z0-9]{4}$/.test(x))||!/^GOCSPX-[A-Za-z0-9_-]{10,}$/.test(secret)||!suffixes.some(x=>secret.endsWith(x)))return {issue:'existing_secret_unverified'};
   }else if(!Array.isArray(web.redirect_uris)||!web.redirect_uris.includes(DRIVE_CALLBACK))return {issue:'redirect_uri_mismatch'};
  }catch{return {issue:'invalid_web_client'};}
 }else if(Object.hasOwn(env,'GOLDY_DRIVE_OAUTH_CLIENT_ID')){
  // Explicitly repair only the public ID; reuse the original secret only after
  // checking the owner's known, still-active masked suffixes. Google validates
  // the pair independently during code exchange. Do not modify the old vars.
  id=String(env.GOLDY_DRIVE_OAUTH_CLIENT_ID||'').trim();secret=String(env.GOOGLE_CLIENT_SECRET||'').trim();
  let suffixes;try{suffixes=JSON.parse(String(env.GOLDY_DRIVE_REUSE_EXISTING_SECRET_SUFFIXES||''))}catch{}
  if(!Array.isArray(suffixes)||!suffixes.length||suffixes.some(x=>typeof x!=='string'||!/^[-_A-Za-z0-9]{4}$/.test(x))||!/^GOCSPX-[A-Za-z0-9_-]{10,}$/.test(secret)||!suffixes.some(x=>secret.endsWith(x)))return {issue:'existing_secret_unverified'};
 }else{
  id=String(env.GOOGLE_CLIENT_ID||'').trim();secret=String(env.GOOGLE_CLIENT_SECRET||'').trim();
 }
 if(!clientPattern.test(id))return {issue:'invalid_client_id'};
 if(!secret||/\s/.test(secret))return {issue:'invalid_client_secret'};
 return {issue:'none',clientId:id,clientSecret:secret};
}
