// Gmail authorization-code + PKCE linking and read-only mail access.
// The browser only ever receives a Google consent URL and normalized mail JSON;
// the refresh token stays encrypted in Firestore and the access token stays in memory here.
import {makeSendLedger,validSendId,stableMessageId} from './mail-send-ledger.mjs';
import {createHash,randomBytes} from 'node:crypto';
import {GMAIL_READ_SCOPE,GMAIL_SEND_SCOPE,isGmailReadScope,isGmailSendScope} from './mail-grants.mjs';

import {mimeParts,gmailMetadataQuery} from './mail-mime.mjs';
import {validateOutgoing,buildMime,MAX_ATTACH_BYTES} from './mail-outgoing.mjs';
const authEndpoint='https://accounts.google.com/o/oauth2/v2/auth';
const tokenEndpoint='https://oauth2.googleapis.com/token';
const revokeEndpoint='https://oauth2.googleapis.com/revoke';
const gmailBase='https://gmail.googleapis.com/gmail/v1/users/me';
const stateCollection='goldyMcpMailLinkV1';
const callbackPath='/mail/oauth/callback';
const stateToken=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{32,256}$/.test(s);
const googleValue=s=>typeof s==='string'&&s.length>=8&&s.length<=8192&&!/[\s\x00-\x1f]/.test(s);
const messageId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{8,64}$/.test(s);
const reply=(status,body)=>({status,body,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const fail=(status=400,reason='invalid_request')=>reply(status,{error:status===503?'temporarily_unavailable':'invalid_request',reason});
const hash=s=>createHash('sha256').update(s).digest('hex');

function headerValue(payload,name){
 const list=Array.isArray(payload?.headers)?payload.headers:[];
 const hit=list.find(h=>String(h?.name||'').toLowerCase()===name);
 return typeof hit?.value==='string'?hit.value:'';
}
// Read body parts, including Gmail's attachment-backed MIME body; never load arbitrary attachments.
async function textBody(payload,mime,loadPart){
 let seen=0,attempts=0,failed=false;
 async function walk(node,depth=0){
  if(!node||depth>12||++seen>120)return '';
  if(String(node.mimeType||'').toLowerCase()===mime&&!node.filename&&!/^attachment\b/i.test(headerValue(node,'content-disposition'))){
   let data=node.body?.data;
   if(!data&&node.body?.attachmentId&&attempts++<3){
    try{const id=node.body.attachmentId;if(typeof id!=='string'||!/^[-_A-Za-z0-9]{1,2048}$/.test(id)||Number(node.body.size)>2*1024*1024)throw Error('body_limit');data=(await loadPart(id)).data}catch{failed=true}
   }
   if(typeof data==='string'&&data.length<=2800000){
    const bytes=Buffer.from(data,'base64url'),charset=headerValue(node,'content-type').match(/charset\s*=\s*["']?([^;"'\s]+)/i)?.[1]||'utf-8';
    let decoded;try{decoded=new TextDecoder(charset).decode(bytes)}catch{decoded=bytes.toString('utf8')}
    if(decoded.trim())return decoded;
   }
  }
  for(const child of Array.isArray(node.parts)?node.parts.slice(0,120):[]){const found=await walk(child,depth+1);if(found)return found}
  return '';
 }
 const value=await walk(payload);return {value,failed};
}
const metaQuery=gmailMetadataQuery();
function summary(one){
 return {id:one.id,threadId:one.threadId,labelIds:one.labelIds||[],internalDate:one.internalDate,snippet:String(one.snippet||'').slice(0,300),subject:headerValue(one.payload,'subject'),from:headerValue(one.payload,'from'),date:headerValue(one.payload,'date'),...mimeParts(one.payload,'gmail')};
}
export function createMailLinkFlow({db,verifyIdentity,store,clientId,clientSecret,origin,site='https://goldy-apps.github.io/mail/',fetcher=fetch,clock=Date.now}){
 if(typeof db?.runTransaction!=='function'||typeof verifyIdentity!=='function'||typeof store?.save!=='function'||
  typeof clientId!=='string'||!clientId||typeof clientSecret!=='string'||!clientSecret||
  !origin?.startsWith('https://')||!site.startsWith('https://'))throw Error('Gmail linking configuration invalid');
 const callbackUri=origin+callbackPath;
 const row=state=>db.collection(stateCollection).doc(hash(state));
 const accessCache=new Map(),ledger=makeSendLedger(db);

 async function google(url,options={}){
  const response=await fetcher(url,{...options,redirect:'error',signal:AbortSignal.timeout(20000)});
  const text=await response.text();
  let data=null;try{data=text?JSON.parse(text):null}catch{data=null}
  return {ok:response.ok,status:response.status,data,text};
 }
 async function identityFromBearer(bearer){
  const m=String(bearer||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);
  if(!m)return null;
  try{
   const account=await verifyIdentity(m[1]);
   return account?.uid&&account.emailVerified===true&&account.disabled!==true?account:null;
  }catch{return null}
 }
 async function accessToken(uid){
  const cached=accessCache.get(uid);
  if(cached&&cached.expiresAt>clock()+30000)return cached.token;
  const grant=await store.get(uid);
  if(grant.status==='revoked')throw Object.assign(Error('Mail authorization has been revoked.'),{code:'revoked'});
  if(grant.status!=='active')throw Object.assign(Error('No Gmail mailbox is linked to this Goldy Account.'),{code:'missing'});
  const form=new URLSearchParams({client_id:clientId,client_secret:clientSecret,refresh_token:grant.refreshToken,grant_type:'refresh_token'});
  const r=await google(tokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
  if(!r.ok||typeof r.data?.access_token!=='string'||!googleValue(r.data.access_token)){
   const reason=String(r.data?.error||'refresh_failed');
   if(reason==='invalid_grant'){accessCache.delete(uid);throw Object.assign(Error('Gmail authorization is no longer valid; please reconnect.'),{code:'revoked'});}
   throw Object.assign(Error('Gmail authorization could not be refreshed ('+reason+').'),{code:'refresh_failed'});
  }
  const ttl=Number(r.data.expires_in)>0?Number(r.data.expires_in):3000;
  accessCache.set(uid,{token:r.data.access_token,expiresAt:clock()+ttl*1000});
  return r.data.access_token;
 }
 async function gmailGet(uid,path){
  const token=await accessToken(uid);
  const r=await google(gmailBase+path,{headers:{Authorization:'Bearer '+token}});
  if(r.status===401){accessCache.delete(uid);const retry=await google(gmailBase+path,{headers:{Authorization:'Bearer '+await accessToken(uid)}});if(retry.ok)return retry.data;throw Object.assign(Error('Gmail rejected the mailbox authorization.'),{code:'unauthorized',status:retry.status});}
  if(!r.ok)throw Object.assign(Error('Gmail request failed ('+r.status+').'),{code:'gmail_error',status:r.status});
  return r.data;
 }

 return {
  callbackUri,
  async increment(uid,cursor){
   const grant=await store.get(uid);
   if(grant.status!=='active')return {unlinked:true};
   // Cursor also binds to the mailbox identity; a rebind always baselines.
   if(!cursor||cursor.email!==grant.email){
    const p=await gmailGet(uid,'/profile');return {cursor:{email:grant.email,id:String(p.historyId)},count:0};
   }
   const ids=new Set();let page='',latest=cursor.id;
   for(let i=0;i<10;i++){
    const q=new URLSearchParams({startHistoryId:cursor.id,historyTypes:'messageAdded',labelId:'INBOX',maxResults:'100'});
    if(page)q.set('pageToken',page);
    let h;try{h=await gmailGet(uid,'/history?'+q)}catch(e){
     if(e.status!==404)throw e;
     const p=await gmailGet(uid,'/profile');return {cursor:{email:grant.email,id:String(p.historyId)},count:0,gap:true};
    }
    for(const item of h.history||[])for(const a of item.messagesAdded||[])if(messageId(a.message?.id))ids.add(a.message.id);
    latest=String(h.historyId||latest);page=h.nextPageToken||'';
    if(!page)return {cursor:{email:grant.email,id:latest},count:ids.size,ids:[...ids]};
   }
   throw Error('Gmail history backlog exceeds bounded job; cursor retained');
  },
  async ready(){return true},
  async status(bearer){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   try{
    const grant=await store.get(identity.uid);
    if(grant.status==='active')return reply(200,{status:'active',email:grant.email});
    return reply(200,{status:grant.status==='revoked'?'revoked':'missing'});
   }catch{return fail(503,'store_unavailable')}
  },
  // Server-side, read-only readiness probe: confirms Render can reach Google,
  // that the OAuth client accepts this redirect URI and that the Gmail scope is allowed.
  // Only reason codes and booleans are returned; no token or secret leaves this process.
  async probe(){
   const state=randomBytes(16).toString('base64url');
   const challenge=createHash('sha256').update(randomBytes(32)).digest('base64url');
   const url=new URL(authEndpoint);
   for(const [k,v] of Object.entries({client_id:clientId,redirect_uri:callbackUri,response_type:'code',scope:GMAIL_READ_SCOPE,access_type:'offline',prompt:'consent',state,code_challenge:challenge,code_challenge_method:'S256'}))url.searchParams.set(k,v);
   let authorization='unreachable',detail='',reachable=false;
   try{
    const response=await fetcher(url.toString(),{redirect:'manual',signal:AbortSignal.timeout(15000)});
    const body=await response.text().catch(()=> '');
    reachable=true;
    const bad=['redirect_uri_mismatch','invalid_client','invalid_scope','invalid_request','access_blocked','admin_policy_enforced','org_internal'].find(k=>body.includes(k));
    detail=bad||'';
    authorization=response.status===200&&!bad?'ok':(bad||('http_'+response.status));
   }catch(e){detail=String(e?.name||'error')}
   let token='unreachable';
   try{
    const body=new URLSearchParams({code:'goldy-probe',client_id:clientId,client_secret:clientSecret,redirect_uri:callbackUri,grant_type:'authorization_code',code_verifier:randomBytes(48).toString('base64url')});
    const r=await google(tokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});
    token=String(r.data?.error||('http_'+r.status));
   }catch(e){token=String(e?.name||'error')}
   return {authorization,redirect_uri:callbackUri,scope:GMAIL_READ_SCOPE,google_reachable:reachable,detail,token_endpoint:token};
  },
  async begin(bearer,{send=false,expectedFrom=''}={}){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   let upgradeEmail='',upgradeFingerprint='';if(send){try{const g=await store.get(identity.uid);if(g.status!=='active'||g.email.toLowerCase()!==String(expectedFrom).toLowerCase())return fail(409,'account_mismatch');upgradeEmail=g.email;upgradeFingerprint=createHash('sha256').update(g.refreshToken).digest('hex')}catch{return fail(503,'store_unavailable')}}
   const state=randomBytes(32).toString('base64url');
   const verifier=randomBytes(48).toString('base64url');
   const challenge=createHash('sha256').update(verifier).digest('base64url');
   try{
    await db.runTransaction(async tx=>tx.create(row(state),{uid:identity.uid,verifier,expiresAt:clock()+600000,action:send?'send_upgrade':'link',...(send?{upgradeEmail,upgradeFingerprint}:{})}));
   }catch{return fail(503,'state_unavailable')}
   const url=new URL(authEndpoint);
   for(const [k,v] of Object.entries({client_id:clientId,redirect_uri:callbackUri,response_type:'code',scope:send?GMAIL_READ_SCOPE+' '+GMAIL_SEND_SCOPE:GMAIL_READ_SCOPE,access_type:'offline',prompt:'consent',include_granted_scopes:'false',state,code_challenge:challenge,code_challenge_method:'S256'}))url.searchParams.set(k,v);
   return reply(200,{authorization_url:url.toString(),expires_in:600});
  },
  async complete({state,code,error}={}){
   if(!stateToken(state))return fail(400,'invalid_state');
   let entry;
   try{
    entry=await db.runTransaction(async tx=>{
     const ref=row(state),snap=await tx.get(ref);
     if(!snap.exists)return null;
     const data=snap.data();
     tx.delete(ref);
     return data?.expiresAt>clock()&&typeof data.uid==='string'&&stateToken(data.verifier)?data:null;
    });
   }catch{return fail(503,'state_unavailable')}
   if(!entry)return fail(400,'expired_state');
   if(error||!googleValue(code))return fail(403,typeof error==='string'?error.slice(0,80):'missing_code');
   try{
    const form=new URLSearchParams({code,client_id:clientId,client_secret:clientSecret,redirect_uri:callbackUri,grant_type:'authorization_code',code_verifier:entry.verifier});
    const granted=await google(tokenEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
    if(!granted.ok)return fail(403,String(granted.data?.error||'token_exchange_failed').slice(0,80));
    const {access_token:accessToken,refresh_token:refreshToken,scope}=granted.data||{};
    if(entry.action==='send_upgrade'&&!isGmailSendScope(scope))return fail(403,'send_scope_required');
    if(!googleValue(accessToken)||!googleValue(refreshToken)||!isGmailReadScope(scope))return fail(403,'insufficient_scope');
    const profile=await google(gmailBase+'/profile',{headers:{Authorization:'Bearer '+accessToken}});
    const address=String(profile.data?.emailAddress||'').trim();
    if(!profile.ok||!/^[^\s@]+@[^\s@]+$/.test(address)||address.length>254)return fail(403,'profile_unavailable');
    if(entry.action==='send_upgrade'){
     const old=await store.get(entry.uid);
     if(old.status!=='active'||address.toLowerCase()!==entry.upgradeEmail.toLowerCase()||old.email.toLowerCase()!==address.toLowerCase()||createHash('sha256').update(old.refreshToken).digest('hex')!==entry.upgradeFingerprint)return fail(409,'account_mismatch');
     if(!await store.upgrade(entry.uid,{refreshToken,email:address,scope},old.email,old.refreshToken))return fail(409,'account_changed');
    }else await store.save(entry.uid,{refreshToken,email:address,...(isGmailSendScope(scope)?{scope}:{})});
    accessCache.delete(entry.uid);
    return reply(200,{status:'linked',email:address});
   }catch{return fail(503,'link_failed')}
  },
  async unbind(bearer){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   let grant;
   try{grant=await store.get(identity.uid)}catch{return fail(503,'store_unavailable')}
   if(grant.status==='active'){
    try{await google(revokeEndpoint,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({token:grant.refreshToken})})}catch{}
   }
   try{await store.revoke(identity.uid)}catch{return fail(503,'store_unavailable')}
   accessCache.delete(identity.uid);
   return reply(200,{status:'revoked'});
  },
  async sendCapabilities(bearer){
   const identity=await identityFromBearer(bearer);if(!identity)return fail(401,'account_required');
   try{const g=await store.get(identity.uid);if(g.status!=='active')return fail(409,'missing');
    const enabled=isGmailSendScope(g.scope);
    return reply(200,{protocol:2,email:g.email,enabled,authorizationRequired:!enabled,cc:enabled,bcc:enabled,attachments:enabled,maxAttachmentBytes:MAX_ATTACH_BYTES});
   }catch{return fail(503,'store_unavailable')}
  },
  async send(bearer,input){
   const identity=await identityFromBearer(bearer);if(!identity)return fail(401,'account_required');
   let g,out;
   try{g=await store.get(identity.uid);if(g.status!=='active'||!isGmailSendScope(g.scope))return fail(403,'send_scope_required');out=validateOutgoing(input,{email:g.email,provider:'gmail'})}catch{return fail(400,'invalid_message_or_account')}
   try{
    accessCache.delete(identity.uid);const token=await accessToken(identity.uid);
    const verified=await google(gmailBase+'/profile',{headers:{Authorization:'Bearer '+token}});if(!verified.ok||String(verified.data?.emailAddress).toLowerCase()!==g.email.toLowerCase())return fail(409,'account_mismatch');
    const latest=await store.get(identity.uid);
    if(latest.status!=='active'||latest.email!==g.email||latest.refreshToken!==g.refreshToken||!isGmailSendScope(latest.scope))return fail(409,'account_changed');
    const claim=await ledger.claim(identity.uid,'gmail',g.email,out);if(!claim.claimed)return claim.row.receipt?reply(200,claim.row.receipt):fail(409,'send_not_confirmed');
    const mime=buildMime(out,{includeBcc:true});
    const r=await google(gmailBase+'/messages/send',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify({raw:mime.raw.toString('base64url')})});
    if(!r.ok)return fail(502,'send_not_confirmed');
    if(!messageId(r.data?.id))return fail(502,'send_not_confirmed');
    let sentRecordConfirmed=Array.isArray(r.data.labelIds)&&r.data.labelIds.includes('SENT');
    const receipt={protocol:2,status:'accepted',provider:'gmail',from:g.email,id:r.data.id,messageId:mime.messageId,submittedAt:mime.date.toISOString(),toAccepted:true,ccAccepted:true,bccAccepted:true,attachmentsAccepted:true,sentRecordConfirmed};
    await ledger.record(identity.uid,'gmail',g.email,out.sendId,receipt);return reply(200,receipt);
   }catch{return fail(502,'send_not_confirmed')}
  },
  async sendStatus(bearer,id,verify=false){
   const identity=await identityFromBearer(bearer);if(!identity)return fail(401,'account_required');
   if(!validSendId(id))return fail(400,'invalid_send_id');
   try{const g=await store.get(identity.uid);if(g.status!=='active')return fail(409,'missing');
    const row=await ledger.get(identity.uid,'gmail',g.email,id);if(!row)return reply(200,{status:'unknown'});
    let sentRecordConfirmed=Boolean(row.receipt?.sentRecordConfirmed);if(verify)try{const m=stableMessageId(id,g.email);const q=new URLSearchParams({q:'in:sent rfc822msgid:'+m,maxResults:'1'});const found=await gmailGet(identity.uid,'/messages?'+q);sentRecordConfirmed=Boolean(found.messages?.length);}catch{}
    return reply(200,{status:row.status,sentRecordConfirmed,messageId:row.messageId});
   }catch{return fail(503,'store_unavailable')}
  },
  async mailbox(bearer){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   try{
    const data=await gmailGet(identity.uid,'/profile');
    return reply(200,{email:String(data.emailAddress||'')});
   }catch(e){return fail(e.code==='missing'||e.code==='revoked'?409:503,e.code||'gmail_error')}
  },
  // Reader sync cursor is separate from the notification-only increment cursor.
  async changes(bearer,{cursor=''}={}){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   if(cursor&&!/^[0-9]{1,32}$/.test(cursor))return fail(400,'invalid_cursor');
   const uid=identity.uid;
   try{
    if(!cursor){const p=await gmailGet(uid,'/profile');return reply(200,{cursor:String(p.historyId),messages:[],removed:[]});}
    const ids=new Set();let page='',latest=cursor;
    for(let i=0;i<10;i++){
     const q=new URLSearchParams({startHistoryId:cursor,maxResults:'100'});
     if(page)q.set('pageToken',page);
     let h;
     try{h=await gmailGet(uid,'/history?'+q)}catch(e){
      if(e.status!==404)throw e;
      return reply(200,{gap:true});
     }
     for(const event of h.history||[]){
      for(const name of ['messagesAdded','messagesDeleted','labelsAdded','labelsRemoved'])
       for(const a of event[name]||[])if(messageId(a.message?.id))ids.add(a.message.id);
     }
     latest=String(h.historyId||latest);page=h.nextPageToken||'';
     if(!page)break;
    }
    if(page||ids.size>500)return reply(200,{gap:true});
    const messages=[],removed=[],all=[...ids];
    for(let i=0;i<all.length;i+=8)await Promise.all(all.slice(i,i+8).map(async id=>{
     let one;
     try{one=await gmailGet(uid,'/messages/'+encodeURIComponent(id)+metaQuery);}
     catch(e){if(e.status===404){removed.push(id);return}throw e}
     messages.push(summary(one));
    }));
    return reply(200,{cursor:latest,messages,removed});
   }catch(e){return fail(e.code==='missing'||e.code==='revoked'?409:503,e.code||'gmail_error')}
  },
  async reconcile(bearer,ids){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   if(!Array.isArray(ids)||ids.length>40||ids.some(id=>!messageId(id)))return fail(400,'invalid_message');
   const messages=[],removed=[],all=[...new Set(ids)];
   try{
    for(let i=0;i<all.length;i+=8)await Promise.all(all.slice(i,i+8).map(async id=>{
     let one;
     try{one=await gmailGet(identity.uid,'/messages/'+encodeURIComponent(id)+metaQuery)}
     catch(e){if(e.status===404){removed.push(id);return}throw e}
     messages.push(summary(one));
    }));
    return reply(200,{messages,removed});
   }catch(e){return fail(e.code==='missing'||e.code==='revoked'?409:503,e.code||'gmail_error')}
  },
  async list(bearer,{limit=25,pageToken=''}={}){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   const size=Math.min(Math.max(Number(limit)||25,1),50);
   try{
    const params=new URLSearchParams({maxResults:String(size),includeSpamTrash:'true'});
    if(pageToken)params.set('pageToken',String(pageToken).slice(0,2048));
    const listing=await gmailGet(identity.uid,'/messages?'+params);
    const ids=(Array.isArray(listing.messages)?listing.messages:[]).map(m=>m?.id).filter(messageId).slice(0,size);
    const messages=[];let incomplete=false;
    for(let i=0;i<ids.length;i+=8){
     const batch=ids.slice(i,i+8);
     const rows=await Promise.all(batch.map(async id=>{
      try{
       const one=await gmailGet(identity.uid,'/messages/'+encodeURIComponent(id)+metaQuery);
       return summary(one);
      }catch{incomplete=true;return null}
     }));
     messages.push(...rows.filter(Boolean));
    }
    if(incomplete)return fail(503,'partial_list_retry');
    return reply(200,{messages,next:typeof listing.nextPageToken==='string'?listing.nextPageToken:''});
   }catch(e){return fail(e.code==='missing'||e.code==='revoked'?409:503,e.code||'gmail_error')}
  },
  async message(bearer,id){
   const identity=await identityFromBearer(bearer);
   if(!identity)return fail(401,'account_required');
   if(!messageId(id))return fail(400,'invalid_message');
   try{
    const one=await gmailGet(identity.uid,'/messages/'+encodeURIComponent(id)+'?format=full');
    const loadPart=part=>gmailGet(identity.uid,'/messages/'+encodeURIComponent(id)+'/attachments/'+encodeURIComponent(part));
    const [plain,rich]=await Promise.all([textBody(one.payload,'text/plain',loadPart),textBody(one.payload,'text/html',loadPart)]);
    if(!plain.value&&!rich.value&&(plain.failed||rich.failed))return fail(503,'body_part_unavailable');
    return reply(200,{id:one.id,labelIds:one.labelIds||[],subject:headerValue(one.payload,'subject'),from:headerValue(one.payload,'from'),to:headerValue(one.payload,'to'),cc:headerValue(one.payload,'cc'),date:headerValue(one.payload,'date'),text:plain.value.slice(0,200000),html:rich.value.slice(0,500000),...mimeParts(one.payload,'gmail')});
   }catch(e){return fail(e.code==='missing'||e.code==='revoked'?409:503,e.code||'gmail_error')}
  }
 };
}
export const MAIL_CALLBACK_PATH=callbackPath;
