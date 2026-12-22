// Candidate OAuth protocol layer. Not mounted on the live gateway.
// Caller must verify Firebase identity and one-time consent/CSRF on the server.
import {validateAuthorization,issueCode,redeemCode,rotateRefresh,tokenDigest} from './oauth-grants.mjs';
const noStore={'Cache-Control':'no-store','Pragma':'no-cache','X-Content-Type-Options':'nosniff'};
const json=(status,body)=>({status,headers:{...noStore,'Content-Type':'application/json; charset=utf-8'},body});
const bad=(error='invalid_request')=>json(400,{error});
export function parseOAuthForm(raw,contentType) {
 if(typeof raw!=='string'||Buffer.byteLength(raw)>16384||
    !/^application\/x-www-form-urlencoded(?:\s*;|\s*$)/i.test(contentType||''))throw Error('invalid_request');
 const params=new URLSearchParams(raw), out=Object.create(null);
 for(const [key,value] of params){
  if(!key||Object.hasOwn(out,key))throw Error('invalid_request');
  out[key]=value;
 }
 return out;
}
export function createOAuthProtocol({issuer,resource,client,store,verifyConsent,clock=Date.now}) {
 const base=new URL(issuer),target=new URL(resource);
 if(base.protocol!=='https:'||base.username||base.password||base.search||base.hash||base.pathname!=='/'||
    target.protocol!=='https:'||target.username||target.password||target.hash||target.origin!==base.origin||
    !client?.id||!Array.isArray(client.redirectUris)||!client.redirectUris.length||typeof verifyConsent!=='function'||
    !['insertCode','transactCode','transactRefresh','readAccess','revokeToken'].every(k=>typeof store?.[k]==='function'))
  throw Error('OAuth configuration incomplete');
 const origin=base.origin;
 const authorizationRedirect=(request,params)=>{
  const redirect=new URL(request.redirectUri);for(const [key,value] of Object.entries(params))redirect.searchParams.set(key,value);
  redirect.searchParams.set('state',request.state);
  if(client.issuerIdentification===true)redirect.searchParams.set('iss',origin);
  return {status:303,headers:{...noStore,Location:redirect.href,'Referrer-Policy':'no-referrer'},body:null};
 };
 const denial=(request,error,status)=>client.issuerIdentification===true?authorizationRedirect(request,{error}):json(status,{error});
 return {
  authorizationMetadata(){return json(200,{issuer:origin,...(client.issuerIdentification===true?{authorization_response_iss_parameter_supported:true}:{}),authorization_endpoint:origin+'/oauth/authorize',
   token_endpoint:origin+'/oauth/token',revocation_endpoint:origin+'/oauth/revoke',
   response_types_supported:['code'],grant_types_supported:['authorization_code','refresh_token'],
   code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['none'],
   revocation_endpoint_auth_methods_supported:['none'],scopes_supported:['memory']})},
  resourceMetadata(){return json(200,{resource,authorization_servers:[origin],scopes_supported:['memory'],bearer_methods_supported:['header']})},
  validateRequest(input){return validateAuthorization(input,client,resource)},
  async approve(input,serverContext){
   let request;
   try{request=validateAuthorization(input,client,resource)}catch{return bad()}
   // Verified one-time consent must be tied to this exact request. Never trust a UID from request input.
   let consent;
   try{consent=await verifyConsent(request,serverContext)}catch{return denial(request,'access_denied',403)}
   if(!consent?.uid||consent.approved!==true)return denial(request,'access_denied',403);
   const {code,record}=issueCode(request,consent.uid,clock());
   try{await store.insertCode(record)}catch{return denial(request,'temporarily_unavailable',503)}
   return authorizationRedirect(request,{code});
  },
  async token(raw,contentType){
   let input;
   try{input=parseOAuthForm(raw,contentType)}catch{return bad()}
   if(input.client_id!==client.id||Object.hasOwn(input,'client_secret'))return bad('invalid_client');
   if(input.resource!==resource)return bad('invalid_target');
   if(!['authorization_code','refresh_token'].includes(input.grant_type))return bad('unsupported_grant_type');
   try{
    const value=input.grant_type==='authorization_code'?await redeemCode(store,input,clock()):await rotateRefresh(store,input,clock());
    return json(200,value);
   }catch(e){return e?.message==='invalid_grant'?bad('invalid_grant'):json(503,{error:'temporarily_unavailable'})}
  },
  async authenticate(token,verifiedUid){
   try{return await store.readAccess(tokenDigest(token),{clientId:client.id,resource,uid:verifiedUid,now:clock()})}catch{return null}
  },
  async revoke(raw,contentType,verifiedUid){
   let input;try{input=parseOAuthForm(raw,contentType)}catch{return bad()}
   if(input.client_id!==client.id||Object.hasOwn(input,'client_secret'))return bad('invalid_client');
   // Until a verified account-bound revocation flow is wired, no anonymous revocation.
   if(typeof verifiedUid!=='string'||!verifiedUid)return json(403,{error:'access_denied'});
   let key;try{key=tokenDigest(input.token)}catch{return json(200,{})}
   try{await store.revokeToken(key,{clientId:client.id,resource,uid:verifiedUid,now:clock()});return json(200,{})}
   catch{return json(503,{error:'temporarily_unavailable'})}
  }
 };
}
