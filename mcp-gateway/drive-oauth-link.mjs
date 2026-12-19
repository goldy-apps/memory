import {createHash,randomBytes} from 'node:crypto';
import {DRIVE_FILE_SCOPE,isDriveFileScope} from './drive-grants.mjs';

const callbackPath='/drive/oauth/callback';
const stateCollection='goldyMcpDriveLinkV1';
const site='https://goldy-apps.github.io';
const hash=s=>createHash('sha256').update(s).digest('hex');
const token=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{32,256}$/.test(s);
const googleValue=s=>typeof s==='string'&&s.length>=8&&s.length<=8192&&!/[\s\x00-\x1f]/.test(s);
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,250}$/.test(s);
const reply=(status,body)=>({status,body,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const fail=(status=400)=>reply(status,{error:status===503?'temporarily_unavailable':'invalid_request'});
const folder='application/vnd.google-apps.folder';
export function createDriveLinkFlow({db,verifyIdentity,saveGrant,getGrant,clientId,clientSecret,origin,callbackUri=origin+callbackPath,fetcher=fetch,clock=Date.now}){
 if(typeof db?.runTransaction!=='function'||typeof verifyIdentity!=='function'||typeof saveGrant!=='function'||
  !clientId||!clientSecret||!origin?.startsWith('https://')||callbackUri!==origin+callbackPath)throw Error('Drive OAuth linking configuration invalid');
 const row=state=>db.collection(stateCollection).doc(hash(state));
 const request=async(url,options)=>{
  const response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Google authorization unavailable');
  return response.json();
 };
 async function identityFromBearer(bearer){
  const m=String(bearer||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);
  if(!m)return null;
  try{
   const account=await verifyIdentity(m[1]);
   return account?.uid&&account.emailVerified===true&&account.disabled!==true?account:null;
  }catch{return null}
 }
 return {
  async status(bearer){
   if(typeof getGrant!=='function')return fail(503);
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401);
   try{
    const record=await getGrant(identity.uid);
    // Never return the encrypted or decrypted Google credential to a browser.
    return reply(200,{status:['active','missing','revoked'].includes(record?.status)?record.status:'missing'});
   }catch{return fail(503)}
  },
  async begin(bearer){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401);
   const state=randomBytes(32).toString('base64url');
   const verifier=randomBytes(32).toString('base64url');
   const challenge=createHash('sha256').update(verifier).digest('base64url');
   try{
    await db.runTransaction(async tx=>tx.create(row(state),{uid:identity.uid,verifier,expiresAt:clock()+300000}));
   }catch{return fail(503)}
   const url=new URL('https://accounts.google.com/o/oauth2/v2/auth');
   for(const [k,v] of Object.entries({client_id:clientId,redirect_uri:callbackUri,response_type:'code',scope:DRIVE_FILE_SCOPE,access_type:'offline',prompt:'consent',include_granted_scopes:'false',state,code_challenge:challenge,code_challenge_method:'S256'}))url.searchParams.set(k,v);
   return reply(200,{authorization_url:url.toString(),expires_in:300});
  },
  async complete({state,code,error}={}){
   if(!token(state)||(!googleValue(code)&&!error))return fail();
   let entry;
   try{
    entry=await db.runTransaction(async tx=>{
     const ref=row(state),snap=await tx.get(ref);
     if(!snap.exists)return null;
     const data=snap.data();
     tx.delete(ref); // one-time, including failed or expired attempts
     return data?.expiresAt>clock()&&typeof data.uid==='string'&&token(data.verifier)?data:null;
    });
   }catch{return fail(503)}
   if(!entry)return fail();
   if(error||!googleValue(code))return fail(403);
   try{
    const form=new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:callbackUri,grant_type:'authorization_code',code_verifier:entry.verifier});
    const granted=await request('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
    if(!googleValue(granted.access_token)||!googleValue(granted.refresh_token)||!isDriveFileScope(granted.scope))return fail(403);
    const headers={Authorization:'Bearer '+granted.access_token};
    const about=await request('https://www.googleapis.com/drive/v3/about?fields=user(permissionId)',{headers});
    if(!validId(about.user?.permissionId))return fail(403);
    const root=await request('https://www.googleapis.com/drive/v3/files/root?fields=id',{headers});
    if(!validId(root.id))return fail(403);
    const owner=hash('uid:'+entry.uid);
    const q="'"+root.id+"' in parents and trashed = false and mimeType = '"+folder+"' and appProperties has { key='goldyMemoryOwner' and value='"+owner+"' } and appProperties has { key='goldyMemoryRole' and value='root' }";
    const list=await request('https://www.googleapis.com/drive/v3/files?'+new URLSearchParams({q,pageSize:'2',fields:'nextPageToken,incompleteSearch,files(id,mimeType,parents,trashed,appProperties)'}),{headers});
    if(list.incompleteSearch||list.nextPageToken||list.files?.length!==1||
     list.files[0].mimeType!==folder||list.files[0].parents?.length!==1||
     list.files[0].parents[0]!==root.id||list.files[0].appProperties?.goldyMemoryOwner!==owner||
     list.files[0].appProperties?.goldyMemoryRole!=='root')return fail(403);
    await saveGrant(entry.uid,{refreshToken:granted.refresh_token,permissionId:about.user.permissionId,scope:DRIVE_FILE_SCOPE});
    return reply(200,{status:'linked'});
   }catch{return fail(503)}
  }
 };
}
export const DRIVE_LINK_ORIGIN=site;
export const DRIVE_LINK_CALLBACK_PATH=callbackPath;
