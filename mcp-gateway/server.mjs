import {readStageChunk} from './mail-chunk-pull.mjs';
import http from 'node:http';
import {initializeGemini} from './gemini-runtime.mjs';
import {initializeMemoryReplica} from './memory-replica.mjs';
import { createHash } from 'node:crypto';
import { readJsonBody, publicRecord } from './request-utils.mjs';
import { isDriveFileScope } from './drive-grants.mjs';
import { memoryRootQuery, validMemoryRoot } from './drive-oauth-link.mjs';
import { inspectDriveClient } from './drive-client-config.mjs';
import { initializeOAuth } from './oauth-runtime.mjs';
import { initializeDriveLink, driveLinkDiagnosticCodes } from './drive-link-runtime.mjs';
import { initializeQQ,initializeAli } from './qq-runtime.mjs';
import { initializeTranslation } from './mail-translate-runtime.mjs';
import { initializeMailSync } from './mail-sync-runtime.mjs';
import { initializeMail, mailRuntimeStatus, inspectOAuthClient } from './mail-runtime.mjs';
import { isOAuthPath } from './oauth-http.mjs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { z } from 'zod';
import { SESv2Client, SendEmailCommand } from '@aws-sdk/client-sesv2';

const E = process.env, version = '20261223-1827';
const required = ['GOLDY_FIREBASE_PROJECT','GOLDY_FIREBASE_API_KEY','GOLDY_ALLOWED_UID'];
const enabled = () => E.GOLDY_GATEWAY_ENABLED === 'true' && required.every(k=>typeof E[k]==='string' && E[k].trim());
const sesReady = () => Boolean(E.AWS_REGION && E.AWS_ACCESS_KEY_ID && E.AWS_SECRET_ACCESS_KEY && E.SES_FROM_EMAIL);
let sesClient;
function getSesClient(){
  if(!sesReady()) throw problem('Amazon SES is not configured on this service.');
  sesClient ??= new SESv2Client({
    region:E.AWS_REGION,
    credentials:{
      accessKeyId:E.AWS_ACCESS_KEY_ID,
      secretAccessKey:E.AWS_SECRET_ACCESS_KEY,
      ...(E.AWS_SESSION_TOKEN?{sessionToken:E.AWS_SESSION_TOKEN}:{})
    }
  });
  return sesClient;
}
async function sendSesEmail({to,subject,text,html}){
  const content={Simple:{
    Subject:{Data:subject,Charset:'UTF-8'},
    Body:{Text:{Data:text,Charset:'UTF-8'},...(html?{Html:{Data:html,Charset:'UTF-8'}}:{})}
  }};
  const response=await getSesClient().send(new SendEmailCommand({
    FromEmailAddress:E.SES_FROM_EMAIL,
    Destination:{ToAddresses:[to]},
    Content:content
  }));
  return {status:'sent',message_id:response.MessageId||null,provider:'amazon-ses',sandbox: E.SES_SANDBOX==='true'};
}
const folderType='application/vnd.google-apps.folder';
const fields='id,name,mimeType,parents,trashed,appProperties,version,modifiedTime';
const hash = s=>createHash('sha256').update(s).digest('hex');
const validId = s=>typeof s==='string' && /^[a-zA-Z0-9_-]{1,250}$/.test(s);
const safeId=s=>{if(!validId(s))throw new Error('Invalid identifier');return s};
const json=(res,status,value)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(value))};
const callbackQuery=u=>new URL(u||'/', 'https://goldy-apps-mcp.onrender.com').searchParams;
const problem=(message)=>new Error(message);
const call=async(url,options={})=>{
  const r=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw problem('External authorization or API request failed ('+r.status+').');
  return r;
};
// New Memory replica/Drive routes are explicitly pilot-scoped, and never affect legacy or mail auth.
function memoryPilotAllowed(uid,env=E){return typeof uid==='string'&&!!uid&&String(env.GOLDY_MEMORY_PILOT_UIDS||'').split(',').map(v=>v.trim()).filter(Boolean).includes(uid);}
async function goldyAuth(req,memoryOnly=false){
  const bearer=(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);
  if(!bearer)throw problem('Goldy Account authentication required.');
  const token=bearer[1], parts=token.split('.');
  if(parts.length!==3)throw problem('A valid Firebase ID token is required in this staging release.');
  let claim;try{claim=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'))}catch{throw problem('Invalid Goldy Account token.')}
  if(claim.aud!==E.GOLDY_FIREBASE_PROJECT||claim.iss!=='https://securetoken.google.com/'+E.GOLDY_FIREBASE_PROJECT||(!memoryOnly&&claim.sub!==E.GOLDY_ALLOWED_UID)||(memoryOnly&&!memoryPilotAllowed(claim.sub))||!claim.sub||!Number.isFinite(claim.exp)||claim.exp<=Date.now()/1000)throw problem('Goldy Account does not match the authorized account.');
  const endpoint='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(E.GOLDY_FIREBASE_API_KEY);
  const lookup=await (await call(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})})).json();
  const user=lookup.users?.[0];
  if(lookup.users?.length!==1||user.localId!==claim.sub||user.emailVerified!==true||user.disabled===true||(memoryOnly&&(!Number.isFinite(claim.auth_time)||Number(user.validSince||0)>claim.auth_time)))throw problem('Goldy Account verification failed.');
  return {uid:user.localId,ownerKey:hash('uid:'+user.localId)};
}
async function driveConnection(grant){
  const client=inspectDriveClient(E);if(client.issue!=='none')throw problem('Drive authorization is not configured.');
  const form=new URLSearchParams({client_id:client.clientId,client_secret:client.clientSecret,refresh_token:grant.refreshToken,grant_type:'refresh_token'});
  const t=await (await call('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form})).json();
  if(typeof t.access_token!=='string'||!t.access_token||!isDriveFileScope(t.scope))throw problem('A verified, limited drive.file grant is required.');
  const headers={Authorization:'Bearer '+t.access_token};
  const api=async(path,opts={})=>(await call('https://www.googleapis.com/drive/v3/'+path,{...opts,headers:{...headers,...opts.headers}})).json();
  const identity=await api('about?fields=user(permissionId)');
  if(identity.user?.permissionId!==grant.permissionId)throw problem('The linked Drive account does not match Goldy Account binding.');
  return {headers,api,scope:t.scope};
}

async function verifiedEmailAccount(req){
  const bearer=(req.headers.authorization||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);
  if(!bearer)throw problem('Goldy Account authentication required.');
  const token=bearer[1],parts=token.split('.');
  if(parts.length!==3)throw problem('A valid Firebase ID token is required.');
  let claim;try{claim=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'))}catch{throw problem('Invalid Goldy Account token.')}
  if(claim.aud!==E.GOLDY_FIREBASE_PROJECT||claim.iss!=='https://securetoken.google.com/'+E.GOLDY_FIREBASE_PROJECT||!claim.sub||!Number.isFinite(claim.exp)||claim.exp<=Date.now()/1000)throw problem('Goldy Account token does not match this project.');
  const endpoint='https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(E.GOLDY_FIREBASE_API_KEY||'');
  const lookup=await (await call(endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token})})).json();
  const user=lookup.users?.[0];
  if(lookup.users?.length!==1||user.localId!==claim.sub||user.emailVerified!==true||user.disabled===true)throw problem('Goldy Account verification failed.');
  if(typeof user.email!=='string'||user.email.trim().toLowerCase()!==E.SES_FROM_EMAIL.trim().toLowerCase())throw problem('Goldy Account is not authorized for this sender.');
  return {uid:user.localId,ownerKey:hash('uid:'+user.localId)};
}
async function authorizedDrive(account,memoryOnly=false){
  const provider=memoryOnly&&memoryDriveGrants?memoryDriveGrants:oauth;
  if(!provider)throw problem('Per-account Drive authorization is not available.');
  let grant;
  try{grant=await provider.getDriveGrant(account.uid)}catch{throw problem('Drive authorization could not be verified.')}
  if(grant.status==='revoked')throw problem('Drive authorization has been revoked.');
  if(grant.status==='missing'){
    // Reuse only the previous, explicitly configured single-owner grant.
    // Validate Google scope and account before saving it; never bypass a revoke.
    if(account.uid!==E.GOLDY_ALLOWED_UID||!E.GOOGLE_REFRESH_TOKEN||!E.GOLDY_DRIVE_PERMISSION_ID)throw problem('No scoped Drive grant is linked to this Goldy Account.');
    const legacy={refreshToken:E.GOOGLE_REFRESH_TOKEN,permissionId:E.GOLDY_DRIVE_PERMISSION_ID};
    const checked=await driveConnection(legacy);
    try{
      await provider.saveDriveGrant(account.uid,{...legacy,scope:checked.scope},{ifMissing:true});
      grant=await provider.getDriveGrant(account.uid);
    }catch{throw problem('Drive authorization could not be saved.')}
  }
  if(grant.status!=='active')throw problem('No active Drive grant is linked to this Goldy Account.');
  const {headers,api}=await driveConnection(grant);
  async function list(q,cap=500){
    let cursor='',rows=[],seen=new Set();
    do{
      const p=new URLSearchParams({q:'trashed = false and ('+q+')',pageSize:'100',fields:'nextPageToken,incompleteSearch,files('+fields+')'});
      if(cursor)p.set('pageToken',cursor);
      const x=await api('files?'+p);
      if(x.incompleteSearch||!Array.isArray(x.files))throw problem('Incomplete Drive listing.');
      rows.push(...x.files);cursor=x.nextPageToken||'';
      if(rows.length>cap||seen.has(cursor)&&cursor)throw problem('Memory listing exceeds safe limit.');
      seen.add(cursor);
    }while(cursor);
    return rows;
  }
  // Use the Drive root alias query rather than reading root metadata directly.
  // Legacy system-only root is allowed only for the explicitly linked and
  // pinned single-owner pilot. Existing v1 grants require an owner-tagged root.
  const allowSystem=oauth?.pilot===true&&account.uid===E.GOLDY_ALLOWED_UID&&!!grant.rootId;
  const roots=await list(memoryRootQuery('root',account.ownerKey,allowSystem),2);
  if(roots.length!==1||!validId(roots[0]?.parents?.[0])||!validMemoryRoot(roots[0],roots[0].parents[0],account.ownerKey,allowSystem))throw problem('Existing authorized Goldy Memory root is not uniquely accessible. No new root or wider permission has been requested.');
  const root=safeId(roots[0].id),parent=safeId(roots[0].parents[0]);
  if(grant.rootId&&grant.rootId!==root)throw problem('Linked memory root changed.');
  async function verifyRoot(){
    const f=await api('files/'+root+'?fields='+encodeURIComponent(fields));
    if(f.id!==root||!validMemoryRoot(f,parent,account.ownerKey,allowSystem))throw problem('Memory root identity changed.');
  }
  await verifyRoot();
  async function find(recordId){
    await verifyRoot();
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(recordId))throw problem('Invalid record identity.');
    const found=await list("'"+root+"' in parents and mimeType = 'application/json' and appProperties has { key='goldyMemoryRecord' and value='"+recordId+"' }",2);
    if(found.length>1)throw problem('Duplicate memory identity; refusing to write.');
    return found[0]||null;
  }
  async function readRecord(f){
    await verifyRoot();
    const meta=await api('files/'+safeId(f.id)+'?fields='+encodeURIComponent(fields));
    if(meta.trashed||meta.mimeType!=='application/json'||meta.parents?.length!==1||meta.parents[0]!==root||meta.appProperties?.goldyMemoryRecord!==f.appProperties?.goldyMemoryRecord)throw problem('Record is outside the verified memory folder.');
    const n=await api('files/'+safeId(meta.id)+'?alt=media');
    if(!n||n.id!==meta.appProperties.goldyMemoryRecord||typeof n.text!=='string'||!Number.isFinite(n.created)||!Number.isFinite(n.updated)||JSON.stringify(n).length>1000000)throw problem('Invalid memory record.');
    return {...n,_driveId:meta.id,_driveVersion:String(meta.version??meta.modifiedTime??'')};
  }
  async function create(record,expected){
    const old=await find(record.id);
    if(old){
      const prior=await readRecord(old);
      if(expected(prior))return {record_id:prior.id,revision:prior._driveVersion,status:'already_exists'};
      throw problem('The same request ID refers to a different or edited record.');
    }
    await verifyRoot();
    const name=(record.document?.title||record.text).replace(/[\x00-\x1f]/g,' ').slice(0,80)||'Memory';
    const metadata={name:name+'.json',mimeType:'application/json',parents:[root],appProperties:{goldyMemoryRecord:record.id}};
    const boundary='goldy_'+hash(record.id+String(Date.now())).slice(0,32);
    const body='--'+boundary+'\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n'+JSON.stringify(metadata)+'\r\n--'+boundary+'\r\nContent-Type: application/json\r\n\r\n'+JSON.stringify(record)+'\r\n--'+boundary+'--\r\n';
    const saved=await (await call('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,version,modifiedTime',{method:'POST',headers:{...headers,'Content-Type':'multipart/related; boundary='+boundary},body})).json();
    if(!validId(saved.id))throw problem('Drive did not confirm the write.');
    const confirm=await find(record.id);
    if(!confirm||confirm.id!==saved.id)throw problem('Write result requires verification; retry with the same request ID.');
    const verified=await readRecord(confirm);
    if(!expected(verified))throw problem('Saved record differs from the requested content.');
    return {record_id:verified.id,revision:verified._driveVersion,status:'created'};
  }
  async function mutate(record,action){
    if(action==='trash'){
      // A listing is not evidence of deletion: verify the actual bound file ID.
      if(!validId(record._driveId)||!record._driveVersion)throw problem('Delete pending: file identity unknown');
      const fileId=safeId(record._driveId);
      const verify=async()=>{await verifyRoot();const r=await call('https://www.googleapis.com/drive/v3/files/'+fileId+'?fields='+encodeURIComponent(fields),{headers});const meta=await r.json();const version=String(meta.version??meta.modifiedTime??'');if(meta.id!==fileId||meta.mimeType!=='application/json'||meta.parents?.length!==1||meta.parents[0]!==root||meta.appProperties?.goldyMemoryRecord!==record.id||!version)throw problem('Delete pending: file identity cannot be verified');return {meta,version,etag:r.headers.get('etag')}};
      const before=await verify();
      if(before.meta.trashed===true)return {id:record.id,fileId,version:before.version,trashed:true};
      if(before.meta.trashed!==false||!before.etag||before.version!==record._driveVersion)throw Object.assign(problem('Cloud version changed'),{status:409});
      const response=await fetch('https://www.googleapis.com/drive/v3/files/'+fileId+'?fields=id,trashed',{method:'PATCH',headers:{...headers,'If-Match':before.etag,'Content-Type':'application/json'},body:JSON.stringify({trashed:true}),signal:AbortSignal.timeout(15000)});
      if(response.status===412)throw Object.assign(problem('Cloud version changed'),{status:409});if(!response.ok)throw problem('Delete unconfirmed');
      const after=await verify();if(after.meta.trashed!==true)throw problem('Delete unconfirmed');return {id:record.id,fileId,version:after.version,trashed:true};
    }
    const old=await find(record.id);
    if(!old){if(record._driveId)throw Object.assign(problem('Cloud record missing'),{status:409});await create(record,x=>JSON.stringify(Object.keys(x).filter(k=>!k.startsWith('_')).sort().map(k=>[k,x[k]]))===JSON.stringify(Object.keys(record).filter(k=>!k.startsWith('_')).sort().map(k=>[k,record[k]])));return {record:await readRecord(await find(record.id))}}
    if(old.id!==record._driveId||String(old.version??old.modifiedTime??'')!==record._driveVersion)throw Object.assign(problem('Cloud version changed'),{status:409});
    await verifyRoot();
    const metaResponse=await call('https://www.googleapis.com/drive/v3/files/'+safeId(old.id)+'?fields='+encodeURIComponent(fields),{headers});
    const etag=metaResponse.headers.get('etag'),meta=await metaResponse.json();
    if(!etag||meta.trashed||meta.parents?.length!==1||meta.parents[0]!==root||meta.appProperties?.goldyMemoryRecord!==record.id||String(meta.version??meta.modifiedTime??'')!==record._driveVersion)throw Object.assign(problem('Conditional Drive write unavailable or version changed'),{status:409});
    const conditional={...headers,'If-Match':etag};
    const clean={...record};delete clean._driveId;delete clean._driveVersion;
    const response=await fetch('https://www.googleapis.com/upload/drive/v3/files/'+old.id+'?uploadType=media&fields=id,version,modifiedTime',{method:'PATCH',headers:{...conditional,'Content-Type':'application/json'},body:JSON.stringify(clean),signal:AbortSignal.timeout(15000)});
    if(response.status===412)throw Object.assign(problem('Cloud version changed'),{status:409});if(!response.ok)throw problem('Write unconfirmed');
    const saved=await readRecord(await find(record.id));if(JSON.stringify(Object.keys(clean).sort().map(k=>[k,clean[k]]))!==JSON.stringify(Object.keys(saved).filter(k=>!k.startsWith('_')).sort().map(k=>[k,saved[k]])))throw Object.assign(problem('Write differs'),{status:409});return {record:saved};
  }
  return {find,readRecord,create,mutate,async delta(known){
    await verifyRoot();
    const rows=await list("'"+root+"' in parents and mimeType = 'application/json'");
    const versions=new Map((Array.isArray(known)?known:[]).slice(0,500).map(x=>[x.id,x]));
    const records=[],seen=new Set();
    for(const f of rows){const id=f.appProperties?.goldyMemoryRecord;if(!id)continue;if(seen.has(id))throw problem('Duplicate memory record');seen.add(id);const k=versions.get(id);if(!k?.dirty&&k?.fileId===f.id&&k.version===String(f.version??f.modifiedTime??''))continue;records.push(await readRecord(f))}
    const deleted=[];
    for(const k of versions.values()){if(seen.has(k.id)||!validId(k.id)||!validId(k.fileId))continue;
      // Missing listing alone could mean access loss or a move. Only accept a verified trash marker.
      try{await verifyRoot();const f=await api('files/'+safeId(k.fileId)+'?fields='+encodeURIComponent(fields));
        if(f.id===k.fileId&&f.trashed===true&&f.parents?.length===1&&f.parents[0]===root&&f.appProperties?.goldyMemoryRecord===k.id&&f.mimeType==='application/json')deleted.push({id:k.id,fileId:k.fileId,version:String(f.version??f.modifiedTime??'')});
      }catch{/* no verified deletion; retain local copy */}
    }
    return {records,present:[...seen],deleted};
  },async search(q,limit){
    await verifyRoot();
    const rows=await list("'"+root+"' in parents and mimeType = 'application/json'");
    const result=[],seen=new Set(),query=q.toLocaleLowerCase();
    for(const f of rows){
      if(!f.appProperties?.goldyMemoryRecord)continue;
      if(seen.has(f.appProperties.goldyMemoryRecord))throw problem('Duplicate memory record identity.');
      seen.add(f.appProperties.goldyMemoryRecord);
      const n=await readRecord(f);
      if((n.text+'\n'+(n.document?.plain||'')).toLocaleLowerCase().includes(query)){
        result.push(publicRecord(n));
        if(result.length>=limit)break;
      }
    }
    return {records:result,limit_reached:result.length===limit};
  }};
}
const reqId=z.string().regex(/^[A-Za-z0-9_-]{8,128}$/);
const title=z.string().trim().min(1).max(250), content=z.string().max(200000);
const reminderTime=z.string().datetime({offset:true});
const timezone=z.literal('Australia/Hobart');
const escaped=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
function dateParts(at){
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Hobart',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(at)).map(p=>[p.type,p.value]));
  return {due:parts.year+'-'+parts.month+'-'+parts.day,dueTime:parts.hour+':'+parts.minute};
}
let writing=false;
async function withWrite(fn){if(writing)throw problem('Another write is active; retry with the same request ID.');writing=true;try{return await fn()}finally{writing=false}}
function makeServer(account){
  const s=new McpServer({name:'goldy-apps',version:'1.0.0'});
  const result=async fn=>{try{return {content:[{type:'text',text:JSON.stringify(await fn())}]}}catch(e){return {isError:true,content:[{type:'text',text:String(e?.message||'Operation failed.').slice(0,300)}]}}};
  async function createNote(a,kind='note'){
    if(oauth?.pilot&&E.GOLDY_MCP_PILOT_WRITES!=='true')throw problem('Pilot write tests are not enabled.');
    const now=Date.now(),id='mcp_'+hash(account.uid+':'+a.request_id).slice(0,48);
    const body=a.content?.trim()||'',text=kind==='document'?a.title:a.title+(body&&body!==a.title?'\n'+body:'');
    const n={id,text,created:now,updated:now,category:null,remark:'',reminder:null};
    if(kind==='document')n.document={kind:'rich-text-v1',title:a.title,plain:body,html:'<p>'+escaped(body).replace(/\r?\n/g,'</p><p>')+'</p>'};
    if(kind==='reminder'){
      const at=Date.parse(a.remind_at);if(!Number.isFinite(at))throw problem('Invalid reminder time.');
      n.reminder={at,repeat:'none',method:'local',fired:false};Object.assign(n,dateParts(at));
    }
    const same=x=>x.text===n.text&&JSON.stringify(x.document??null)===JSON.stringify(n.document??null)&&((x.reminder?.at??null)===(n.reminder?.at??null))&&((x.reminder?.method??null)===(n.reminder?.method??null))&&((x.reminder?.repeat??null)===(n.reminder?.repeat??null));
    return withWrite(async()=>{const d=await authorizedDrive(account);if(n.reminder&&n.reminder.at<=Date.now()&&!await d.find(id))throw problem('Choose a future reminder time.');
      const saved=await d.create(n,same);return {...saved,...(kind==='reminder'?{reminder_record_saved:true,notification_status:'not_scheduled',note:'Existing Magic Memory local timer may notify only while the app is open. Apple/system push has not been scheduled.'}:{})}});
  }
  s.registerTool('create_note',{description:'Create one note in the existing authorized Goldy Memory cloud library; never overwrites an existing record.',inputSchema:{title,content,request_id:reqId}},a=>result(()=>createNote(a)));
  s.registerTool('create_reminder',{description:'Save one reminder record in Magic Memory; does not schedule Apple or background notifications.',inputSchema:{title,content,remind_at:reminderTime,timezone,request_id:reqId}},a=>result(()=>createNote(a,'reminder')));
  s.registerTool('create_note_and_reminder',{description:'Save note and reminder as the same record; no duplicate note or external push.',inputSchema:{note:z.object({title,content}),reminder:z.object({remind_at:reminderTime,timezone}),request_id:reqId}},a=>result(()=>createNote({...a.note,...a.reminder,request_id:a.request_id},'reminder')));
  s.registerTool('save_document',{description:'Save a plain text document using the existing rich-text-v1 memory structure; no arbitrary HTML.',inputSchema:{title,content:content.min(1),format:z.literal('plain_text'),request_id:reqId}},a=>result(()=>createNote(a,'document')));
  if(!oauth?.pilot) s.registerTool('send_email',{description:'Send one email through the configured Amazon SES identity. This tool does not read mail, delete mail, or modify existing records.',inputSchema:{to:z.string().email(),subject:title,text:content.min(1).max(200000),html:content.max(500000).optional()}},a=>result(async()=>{if(!E.GOLDY_ALLOWED_UID||account.uid!==E.GOLDY_ALLOWED_UID)throw problem('Email sender is not authorized.');return sendSesEmail(a)}));
  s.registerTool('search_memory',{description:'Search only the existing verified Goldy Memory records; no full Drive search.',inputSchema:{query:z.string().trim().min(1).max(250),limit:z.number().int().min(1).max(20).default(10)},annotations:{readOnlyHint:true}},a=>result(async()=>{const d=await authorizedDrive(account);return d.search(a.query,a.limit)}));
  s.registerTool('get_memory_record',{description:'Read one existing Goldy Memory record by its stable record ID, only inside the verified account folder.',inputSchema:{record_id:z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)},annotations:{readOnlyHint:true}},a=>result(async()=>{const d=await authorizedDrive(account);const f=await d.find(a.record_id);return f?{status:'found',record:publicRecord(await d.readRecord(f))}:{status:'not_found'}}));
  return s;
}
let oauth=null;
try{oauth=await initializeOAuth(E)}catch{console.error('OAuth initialization failed; gateway remains locked.')}
let driveLink=null;
try{driveLink=await initializeDriveLink(E)}catch{const codes=driveLinkDiagnosticCodes(E);console.error('Drive linking remains locked; safe diagnostics: '+(codes.length?codes.join(','):'firebase_sdk_initialization_failed'))}
let mailLink=null;
try{mailLink=await initializeMail(E)}catch(e){console.error('Gmail linking initialization failed; Gmail linking remains locked: '+String(e?.message||'error'))}
let qqMail=null;
try{qqMail=await initializeQQ(E)}catch{console.error('QQ Mail remains disabled: configuration incomplete.');}
let aliMail=null;try{aliMail=await initializeAli(E)}catch{console.error('Ali Mail remains disabled: configuration incomplete.');}
let mailTranslation=null;try{mailTranslation=await initializeTranslation(E)}catch{}
let mailSync=null;try{mailSync=await initializeMailSync(E,{mailLink,qqMail,aliMail})}catch{console.error('Mail background configuration incomplete')}
const staging=()=>E.GOLDY_STAGING_FIREBASE_BEARER==='true'&&E.GOLDY_OAUTH_ENABLED!=='true';
const gatewayReady=()=>((oauth?.pilot===true&&E.GOLDY_OAUTH_PILOT_ENABLED==='true')||(enabled()&&(!!oauth||staging())));
let memoryDriveGrants=null;
if(E.GOLDY_MEMORY_MULTIUSER_DRIVE_VERIFIED==='true')try{
 const {createDriveGrantStore,driveEncryptionKey}=await import('./drive-grants.mjs');
 const {resolveGoldyServiceAccount}=await import('./drive-link-runtime.mjs');
 const cred=resolveGoldyServiceAccount(E);if(cred.issue!=='none')throw Error('invalid credential');
 const [{initializeApp,cert},{getFirestore}]=await Promise.all([import('firebase-admin/app'),import('firebase-admin/firestore')]);
 const app=initializeApp({projectId:'goldy-apps-account',credential:cert(cred.key)},'goldy-memory-drive');
 const store=createDriveGrantStore(getFirestore(app),driveEncryptionKey(E.GOLDY_DRIVE_TOKEN_ENCRYPTION_KEY));
 memoryDriveGrants={getDriveGrant:uid=>store.get(uid),saveDriveGrant:(uid,grant,options)=>store.save(uid,grant,options)};
}catch{console.error('Memory multiuser Drive grants disabled')}
let memoryReplica=null;try{memoryReplica=await initializeMemoryReplica(E)}catch{console.error('Memory replica remains disabled')}
let gemini=null;try{gemini=await initializeGemini(E)}catch{console.error("Gemini pilot remains disabled")}
const host=http.createServer(async(req,res)=>{
  const path=(req.url||'').split('?')[0];
  const origin=String(req.headers.origin||'');
  if(path==='/ai/gemini'){
    if(!['https://goldy-apps.github.io','https://goldyai.top','https://www.goldyai.top'].includes(origin))return json(res,403,{error:'invalid_origin'});
    res.setHeader('Access-Control-Allow-Origin',origin);res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');res.setHeader('Vary','Origin');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    if(req.method!=='POST')return json(res,405,{error:'unsupported_method'});
    if(!gemini)return json(res,503,{error:'gemini_not_enabled'});
    try{const uid=await gemini.authenticate(req);const input=await readJsonBody(req,64000);if(input?.action==='bind')await gemini.checkClientStorage(req);return json(res,200,await gemini.execute(uid,input))}
    catch(e){const status=[400,401,409,413,422,429,503].includes(e?.status)?e.status:400;return json(res,status,{error:typeof e?.code==='string'&&/^[a-z_]+$/.test(e.code)?e.code:'request_failed'})}
  }
  if(path==='/mail/relay-execution/redeem'){
    if(req.method!=='POST'||origin)return json(res,404,{error:'not_found'});
    try{const t=await readJsonBody(req,1024),route=t?.provider==='qq'?qqMail:t?.provider==='ali'?aliMail:null;
     if(!route?.redeemExecution||!await route.redeemExecution(t))return json(res,409,{redeemed:false});
     return json(res,200,{redeemed:true});
    }catch{return json(res,409,{redeemed:false});}
  }
  if(path.startsWith('/mail/relay-chunk/')){
    if(req.method!=='GET'||origin)return json(res,404,{error:'not_found'});
    const token=String(req.headers.authorization||'').match(/^Bearer ([a-f0-9]{64})$/)?.[1]||'';
    const index=path.slice('/mail/relay-chunk/'.length);
    const data=/^(0|[1-9][0-9]{0,2})$/.test(index)?readStageChunk(token,Number(index)):null;
    if(!data)return json(res,404,{error:'not_found'});
    res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Length':data.length,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});return res.end(data);
  }
  if(origin==='https://goldy-apps.github.io'){
    res.setHeader('Access-Control-Allow-Origin',origin);
    res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
    res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS');
    res.setHeader('Vary','Origin');
  }
  if(path==='/memory/personal-write'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    if(req.method!=='POST')return json(res,405,{error:'unsupported_method'});
    if(E.GOLDY_MEMORY_PERSONAL_WRITE_ENABLED!=='true')return json(res,503,{error:'personal_write_not_enabled'});
    let account;try{account=await goldyAuth(req,true)}catch{return json(res,401,{error:'authentication_required'})}
    try{const input=await readJsonBody(req,220000),n=input.record;if(!['save','trash'].includes(input.action)||!n||!validId(n.id)||typeof n.text!=='string'||!Number.isFinite(n.created)||!Number.isFinite(n.updated))return json(res,400,{error:'invalid_record'});
      const drive=await authorizedDrive(account,true);return json(res,200,await withWrite(()=>drive.mutate(n,input.action)));
    }catch(e){return json(res,e.status||503,{error:e.status===409?'version_conflict':'personal_write_unavailable'})}
  }
  if(path==='/memory/personal-delta'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    if(req.method!=='POST')return json(res,405,{error:'unsupported_method'});
    if(E.GOLDY_MEMORY_PERSONAL_DELTA_ENABLED!=='true')return json(res,503,{error:'personal_delta_not_enabled'});
    let account;try{account=await goldyAuth(req,true)}catch{return json(res,401,{error:'authentication_required'})}
    try{const input=await readJsonBody(req,120000);const drive=await authorizedDrive(account,true);return json(res,200,await drive.delta(input.known))}catch{return json(res,503,{error:'personal_delta_unavailable'})}
  }
  if(path==='/memory/personal-create'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    if(req.method!=='POST')return json(res,405,{error:'unsupported_method'});
    if(E.GOLDY_MEMORY_PERSONAL_CREATE_ENABLED!=='true')return json(res,503,{error:'personal_create_not_enabled'});
    let account;try{account=await goldyAuth(req,true)}catch{return json(res,401,{error:'authentication_required'})}
    try{const n=await readJsonBody(req,220000);if(!n||!validId(n.id)||n.id.length>128||n._driveId||typeof n.text!=='string'||!Number.isFinite(n.created)||!Number.isFinite(n.updated))return json(res,400,{error:'invalid_record'});
      const clean=x=>JSON.stringify(Object.keys(x).filter(k=>!k.startsWith('_')).sort().map(k=>[k,x[k]]));
      const drive=await authorizedDrive(account,true);await withWrite(()=>drive.create(n,x=>clean(x)===clean(n)));const f=await drive.find(n.id);if(!f)throw Error('unconfirmed');const saved=await drive.readRecord(f);if(clean(saved)!==clean(n))throw Error('unconfirmed');return json(res,200,{record:saved});
    }catch{return json(res,503,{error:'personal_create_unavailable'})}
  }
  if(path==='/memory/replica'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end()}
    if(req.method!=='POST')return json(res,405,{error:'unsupported_method'});
    if(!memoryReplica)return json(res,503,{error:'replica_not_enabled'});
    let account;try{account=await goldyAuth(req,true)}catch{return json(res,401,{error:'authentication_required'})}
    try{const data=await readJsonBody(req,220000);return json(res,200,await memoryReplica(account.ownerKey,data))}catch(e){return json(res,e.status||503,{error:e.status?e.message:'replica_unavailable'})}
  }
  if(path==='/email/oauth-config'&&req.method==='GET'){
    const publicClientId=inspectOAuthClient(E).clientId||'';
    if(!/^[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com$/.test(publicClientId))return json(res,503,{error:'Gmail OAuth client is not configured.'});
    return json(res,200,{gmailClientId:publicClientId});
  }
  if(path==='/mail/ready'&&req.method==='GET'){
    // Booleans only: never echo a secret, client secret or token.
    const base={configured:Boolean(mailLink),...mailRuntimeStatus(E)};
    if(callbackQuery(req.url).get('probe')==='1'){
      if(!mailLink)return json(res,200,{...base,probe:{error:'not_configured'}});
      try{return json(res,200,{...base,probe:await mailLink.probe()})}catch{return json(res,200,{...base,probe:{error:'probe_failed'}})}
    }
    return json(res,200,base);
  }
  if(path==='/mail/translate'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    if(req.method!=='POST')return json(res,405,{error:'unsupported_method'});
    if(!mailTranslation)return json(res,503,{error:'translation_not_configured'});
    try{const input=await readJsonBody(req,80000);const r=await mailTranslation(req.headers.authorization,input);return json(res,r.status,r.body)}catch{return json(res,503,{error:'translation_unavailable'})}
  }
  if(path==='/mail/sync/config'||path==='/mail/sync/register'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    if(!mailSync)return json(res,503,{error:'background_not_configured'});
    if(path.endsWith('/config')&&req.method==='GET')return json(res,200,{background:true,push:mailSync.publicConfig});
    if(path.endsWith('/register')&&req.method==='POST'){
      try{const input=await readJsonBody(req,8000);if(input.token&&!mailSync.publicConfig)return json(res,503,{error:'push_not_configured'});const r=await mailSync.register(req.headers.authorization,input);return json(res,r.status,r.body)}catch{return json(res,503,{error:'background_unavailable'})}
    }return json(res,405,{error:'unsupported_method'});
  }
  if(path.startsWith('/mail/qq/')||path.startsWith('/mail/ali/')){
    const route=path.startsWith('/mail/qq/')?qqMail:aliMail;
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'invalid_origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    if(!route)return json(res,503,{error:'mail_provider_disabled'});
    try { const r=await route(req);return json(res,r.status,r.body); }
    catch { return json(res,500,{error:'qq_operation_failed'}); }
  }
  if(path.startsWith('/mail/')){
    const site='https://goldy-apps.github.io';
    const sitePage=site+'/mail/';
    if(path==='/mail/oauth/callback'){
      if(req.method!=='GET'){res.setHeader('Allow','GET');return json(res,405,{error:'Unsupported method'});}
      if(!mailLink)return json(res,503,{error:'Gmail linking is not configured.'});
      let callbackUrl;
      try{callbackUrl=new URL(req.url,sitePage)}catch{return json(res,400,{error:'Invalid callback'});}
      if(['state','code','error'].some(k=>callbackUrl.searchParams.getAll(k).length>1))return json(res,400,{error:'Invalid callback'});
      const result=await mailLink.complete({state:callbackUrl.searchParams.get('state'),code:callbackUrl.searchParams.get('code'),error:callbackUrl.searchParams.get('error')});
      const ok=result.status===200;
      const target=ok?sitePage+'?mail=linked':sitePage+'?mail=error&reason='+encodeURIComponent(String(result.body?.reason||result.body?.error||'link_failed'));
      res.writeHead(303,{'Location':target,'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'});
      return res.end();
    }
    if(origin!==site)return json(res,403,{error:'Invalid Origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    const need=(method)=>{
      if(req.method!==method){res.setHeader('Allow',method+', OPTIONS');json(res,405,{error:'Unsupported method'});return false}
      return true;
    };
    if(!mailLink)return json(res,503,{error:'Gmail linking is not configured.'});
    const bearer=req.headers.authorization;
    if(path==='/mail/oauth/status'){if(!need('POST'))return true;const r=await mailLink.status(bearer);return json(res,r.status,r.body);}
    if(path==='/mail/oauth/start'){if(!need('POST'))return true;const r=await mailLink.begin(bearer);return json(res,r.status,r.body);}
    if(path==='/mail/send-capabilities'){if(!need('GET'))return true;const r=await mailLink.sendCapabilities(bearer);return json(res,r.status,r.body);}
    if(path==='/mail/oauth/send-start'){if(!need('POST'))return true;let input;try{input=await readJsonBody(req,2048)}catch{return json(res,400,{error:'Invalid request'})}const r=await mailLink.begin(bearer,{send:true,expectedFrom:input?.expectedFrom});return json(res,r.status,r.body);}
    if(path==='/mail/send-status'){if(!need('GET'))return true;const q=callbackQuery(req.url);const r=await mailLink.sendStatus(bearer,q.get('sendId'),q.get('verify')==='1');return json(res,r.status,r.body);}
    if(path==='/mail/send'){if(!need('POST'))return true;let input;try{input=await readJsonBody(req,3*1024*1024)}catch(e){return json(res,e.status===413?413:400,{error:'Invalid request'})}const r=await mailLink.send(bearer,input);return json(res,r.status,r.body);}
    if(path==='/mail/unbind'){if(!need('POST'))return true;const r=await mailLink.unbind(bearer);return json(res,r.status,r.body);}
    if(path==='/mail/profile'){if(!need('GET'))return true;const r=await mailLink.mailbox(bearer);return json(res,r.status,r.body);}
    if(path==='/mail/changes'){if(!need('GET'))return true;const q=callbackQuery(req.url);const r=await mailLink.changes(bearer,{cursor:q.get('cursor')||''});return json(res,r.status,r.body);}
    if(path==='/mail/reconcile'){if(!need('POST'))return true;let input;try{input=await readJsonBody(req,4096)}catch{return json(res,400,{error:'Invalid request'})}const r=await mailLink.reconcile(bearer,input?.ids);return json(res,r.status,r.body);}
    if(path==='/mail/messages'){if(!need('GET'))return true;const q=callbackQuery(req.url);const r=await mailLink.list(bearer,{limit:q.get('limit')||25,pageToken:q.get('page')||''});return json(res,r.status,r.body);}
    if(path.startsWith('/mail/messages/')){if(!need('GET'))return true;const r=await mailLink.message(bearer,decodeURIComponent(path.slice('/mail/messages/'.length)));return json(res,r.status,r.body);}
    return json(res,404,{error:'Not found'});
  }
  if(path==='/email/send'&&req.method==='OPTIONS'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'Invalid Origin'});
    res.writeHead(204);return res.end();
  }
  if(path==='/drive/ready'&&req.method==='GET'){
    return json(res,200,{configured:!!driveLink,googleClientIssue:inspectDriveClient(E).issue,callbackConfigured:E.GOLDY_DRIVE_REDIRECT_URI==='https://goldy-apps-mcp.onrender.com/drive/oauth/callback',oauthPilot:oauth?.pilot===true});
  }
  if(path==='/drive/oauth/status'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'Invalid Origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    if(req.method!=='POST'){res.setHeader('Allow','POST, OPTIONS');return json(res,405,{error:'Unsupported method'});}
    if(!driveLink)return json(res,503,{error:'Drive OAuth linking is not enabled.'});
    const result=await driveLink.status(req.headers.authorization);
    return json(res,result.status,result.body);
  }
  if(path==='/drive/oauth/start'){
    if(origin!=='https://goldy-apps.github.io')return json(res,403,{error:'Invalid Origin'});
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    if(req.method!=='POST'){res.setHeader('Allow','POST, OPTIONS');return json(res,405,{error:'Unsupported method'});}
    if(!driveLink)return json(res,503,{error:'Drive OAuth linking is not enabled.'});
    const result=await driveLink.begin(req.headers.authorization);
    return json(res,result.status,result.body);
  }
  if(path==='/drive/oauth/callback'){
    if(req.method!=='GET'){res.setHeader('Allow','GET');return json(res,405,{error:'Unsupported method'});}
    if(!driveLink)return json(res,503,{error:'Drive OAuth linking is not enabled.'});
    let url;
    try{url=new URL(req.url,E.RENDER_EXTERNAL_URL)}catch{return json(res,400,{error:'Invalid callback'});}
    if(['state','code','error'].some(k=>url.searchParams.getAll(k).length>1))return json(res,400,{error:'Invalid callback'});
    const result=await driveLink.complete({state:url.searchParams.get('state'),code:url.searchParams.get('code'),error:url.searchParams.get('error')});
    const success=result.status===200,pending=result.status===202;
    const reasons={invalid_callback:'授权回调格式无效。',state_storage_failed:'后台授权状态暂不可用。',state_expired:'授权页面已过期，请重新打开。',google_consent_denied:'Google 尚未允许此次授权。',token_exchange_failed:'Google 授权令牌交换失败。',limited_grant_missing:'Google 未返回所需的指定文件授权。',drive_identity_failed:'无法验证 Google Drive 账号。',root_lookup_failed:'无法检查原有魔法记忆文件夹。',root_ambiguous:'检测到多个魔法记忆文件夹，已停止。',root_not_accessible:'本次授权看不到原有魔法记忆文件夹。',root_identity_mismatch:'文件夹不属于本次绑定身份。',grant_storage_failed:'后台安全保存授权失败。',existing_binding_mismatch:'现有绑定使用不同的云盘或文件夹，已保留原授权。'};
    const reason=Object.hasOwn(reasons,result.body?.reason)?result.body.reason:'invalid_callback';
    console.info('Drive OAuth callback '+(success?'linked':pending?'pending_'+reason:reason));
    res.writeHead(success||pending?200:400,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"});
    return res.end('<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Goldy Apps 云端授权</title><body><main><h1>'+ (success?'Google Drive 绑定成功':pending?'Google Drive 授权已保存，待文件夹确认':'Google Drive 绑定未完成')+'</h1><p>'+(success?'已安全绑定至当前 Goldy Account，可以关闭此页面。':reasons[reason]+(pending?' 授权已加密暂存，请返回联测页检查状态，不用立即重新授权。':' 请返回 Goldy Apps。'))+'</p></main></body></html>');
  }
  if(path==='/drive/grant'){
    if(!oauth||!gatewayReady())return json(res,503,{error:'Per-account Drive authorization is not available.'});
    if(req.headers.origin&&req.headers.origin!==E.RENDER_EXTERNAL_URL)return json(res,403,{error:'Invalid Origin'});
    if(req.method!=='GET'&&req.method!=='DELETE'){res.setHeader('Allow','GET, DELETE');return json(res,405,{error:'Unsupported method'});}
    let identity;
    try{identity=await oauth.authenticate(req.headers.authorization)}catch{}
    if(!identity)return json(res,401,{error:'Verified Goldy Account authorization required.'});
    try{
      if(req.method==='DELETE'){await oauth.revokeDriveGrant(identity.uid);return json(res,200,{status:'revoked'});}
      const {status}=await oauth.getDriveGrant(identity.uid);
      return json(res,200,{status});
    }catch{return json(res,503,{error:'Drive authorization could not be verified.'});}
  }
  if(path==='/email/send'){
    if(req.method!=='POST'){res.setHeader('Allow','POST');return json(res,405,{error:'POST required'})}
    if(!sesReady())return json(res,503,{error:'Amazon SES is not configured.'});
    if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'JSON required'});
    try{await verifiedEmailAccount(req)}catch{return json(res,401,{error:'Verified Goldy Account authorization required.'})}
    let data;
    try{data=await readJsonBody(req)}catch(e){return json(res,e.status===413?413:400,{error:e.status===413?'Request too large':'Invalid JSON'})}
    try{
      const input=z.object({to:z.string().email(),subject:title,text:content.min(1).max(200000),html:content.max(500000).optional()}).parse(data);
      return json(res,200,await sendSesEmail(input));
    }catch(e){return json(res,400,{error:String(e?.message||'Invalid email request').slice(0,300)})}
  }
  if(req.method==='GET'&&(path==='/'||path==='/healthz'))return json(res,200,{service:'Goldy Apps MCP',version,stage:'candidate',authorization:gatewayReady()?(oauth?.pilot?'pilot_unverified':'configured_unverified'):'locked',email:sesReady()?'ses_configured':'ses_unconfigured',data_sync_verified:false});
  if(isOAuthPath(path)){
    if(!oauth||!gatewayReady())return json(res,503,{error:'OAuth authorization is locked pending verified integration.'});
    return oauth.http(req,res);
  }
  if(path!=='/mcp')return json(res,404,{error:'Not found'});
  const expectedOrigin=E.RENDER_EXTERNAL_URL;
  if(req.headers.origin&&req.headers.origin!==expectedOrigin)return json(res,403,{error:'Invalid Origin'});
  if(!gatewayReady())return json(res,503,{error:'Gateway locked. Goldy Account and scoped Drive authorization have not been configured.'});
  let account;
  try{
    if(oauth){const grant=await oauth.authenticate(req.headers.authorization);if(!grant)throw problem('Invalid grant');account={uid:grant.uid,ownerKey:hash('uid:'+grant.uid)}}
    else if(staging())account=await goldyAuth(req);
    else throw problem('Authorization locked');
  }catch{
    if(oauth)res.setHeader('WWW-Authenticate','Bearer resource_metadata="'+oauth.resourceMetadata+'"');
    return json(res,401,{error:'Verified Goldy Account authorization required.'});
  }
  if(req.method!=='POST') {res.setHeader('Allow','POST');return json(res,405,{error:'Stateless MCP supports POST only.'})}
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return json(res,415,{error:'JSON required'});
  let data;
  try{data=await readJsonBody(req)}catch(e){return json(res,e.status===413?413:400,{error:e.status===413?'Request too large':'Invalid JSON'})}
  const s=makeServer(account),t=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
  res.on('close',()=>{void t.close().catch(()=>{});void s.close().catch(()=>{})});
  try{await s.connect(t);await t.handleRequest(req,res,data)}catch{if(!res.headersSent)json(res,500,{error:'MCP request failed.'})}
});
host.requestTimeout=45000;host.headersTimeout=15000;
host.listen(Number(E.PORT||10000),'0.0.0.0',()=>console.log('Goldy Apps MCP candidate listening; authorization '+(gatewayReady()?'configured':'locked')));
process.on('SIGTERM',()=>host.close(()=>process.exit(0)));

