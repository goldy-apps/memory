import {createCipheriv, createDecipheriv, createHash, randomBytes} from 'node:crypto';

import {mimeParts,parsedAttachment} from './mail-mime.mjs';
import {validateOutgoing,buildMime,MAX_ATTACH_BYTES} from './mail-outgoing.mjs';
export const QQ_IMAP = Object.freeze({host:'imap.qq.com', port:993});
export const QQ_SMTP = Object.freeze({host:'smtp.qq.com', port:465});
const ALI_IMAP=Object.freeze({host:'imap.qiye.aliyun.com',port:993});
const ALI_SMTP=Object.freeze({host:'smtp.qiye.aliyun.com',port:465});
const validUid = v => typeof v==='string' && v.length>0 && v.length<=128 && !/[\x00-\x1f\x7f]/.test(v);
const validAddress = v => typeof v==='string' && v.length<=254 && /^[A-Za-z0-9_+.-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(v);
const validCode = v => typeof v==='string' && /^[A-Za-z0-9]{12,128}$/.test(v);
export function validateQQGrant(input,provider='qq') {
  const email = typeof input?.email==='string' ? input.email.trim().toLowerCase() : '';
  const code = typeof input?.code==='string' ? input.code.trim() : '';
  const domain=provider==='qq'?'@qq.com':provider==='ali'?'@goldyai.top':null;
  const codeValid=provider==='qq'?validCode(code):provider==='ali'&&typeof code==='string'&&/^[\x21-\x7e]{8,128}$/.test(code);
  if(!domain||!validAddress(email)||!email.endsWith(domain)||!codeValid)throw new Error('Invalid mailbox or client-specific authorization code.');
  return {email,code};
}

// Call only after the server verifies the user's Firebase ID token and extracts its UID.
export function createQQGrantStore(db, key, provider='qq') {
  if(!['qq','ali'].includes(provider))throw Error('Unsupported mailbox provider');
  if (!Buffer.isBuffer(key) || key.length!==32) throw new Error('QQ grant key not configured.');
  const secret = Buffer.from(key);
  const aad = uid => Buffer.from(JSON.stringify(['goldy-mcp-'+provider+'-mail-grant',1,uid]));
  const ref = uid => {
    if (!validUid(uid)) throw new Error('Invalid Goldy Account UID.');
    return db.collection(provider==='qq'?'goldyMcpQQMailGrantsV1':'goldyMcpAliMailGrantsV1').doc(createHash('sha256').update(uid).digest('hex'));
  };
  return {
    async save(uid, input) {
      const doc = ref(uid), grant = validateQQGrant(input,provider), iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm',secret,iv);
      cipher.setAAD(aad(uid));
      const encrypted = Buffer.concat([cipher.update(JSON.stringify(grant),'utf8'),cipher.final()]);
      await doc.set({v:1,iv:iv.toString('base64url'),ciphertext:encrypted.toString('base64url'),tag:cipher.getAuthTag().toString('base64url'),updatedAt:Date.now()});
    },
    async get(uid) {
      const snap = await ref(uid).get();
      if (!snap.exists) return null;
      try {
        const r=snap.data();
        const iv=Buffer.from(r.iv,'base64url'), tag=Buffer.from(r.tag,'base64url');
        if (r.v!==1 || iv.length!==12 || tag.length!==16 || typeof r.ciphertext!=='string' || r.ciphertext.length>2048) throw new Error();
        const cipher=createDecipheriv('aes-256-gcm',secret,iv,{authTagLength:16});
        cipher.setAAD(aad(uid)); cipher.setAuthTag(tag);
        return validateQQGrant(JSON.parse(Buffer.concat([cipher.update(Buffer.from(r.ciphertext,'base64url')),cipher.final()]).toString('utf8')),provider);
      } catch { throw new Error('Stored QQ mailbox credential could not be verified.'); }
    },
    async revoke(uid) { await ref(uid).delete(); }
  };
}

const string=(v,max)=>String(v??'').slice(0,max);
const cleanAddress = row => validAddress(row?.address) ? row.address : '';
const addresses = field => (Array.isArray(field)?field:[]).map(cleanAddress).filter(Boolean).join(', ').slice(0,4000);
const row = values => ({to:addresses(values.envelope?.to),uid:values.uid,from:cleanAddress(values.envelope?.from?.[0]),subject:string(values.envelope?.subject,600),date:(values.internalDate instanceof Date && Number.isFinite(values.internalDate.getTime()))?values.internalDate.toISOString():null,...mimeParts(values.bodyStructure,'imap')});

export function createQQTransport({ImapFlow,createTransport,simpleParser,sendEnabled=false,provider='qq'}) {
  if(!['qq','ali'].includes(provider))throw Error('Unsupported mailbox provider');
  const imapServer=provider==='qq'?QQ_IMAP:ALI_IMAP,smtpServer=provider==='qq'?QQ_SMTP:ALI_SMTP;
  async function imap(input, run) {
    const {email,code}=validateQQGrant(input,provider);
    const client=new ImapFlow({...imapServer,secure:true,auth:{user:email,pass:code},tls:{rejectUnauthorized:true,minVersion:'TLSv1.2'},logger:false,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableAutoIdle:true});
    client.on('error',()=>{});
    try { await client.connect(); return await run(client); }
    catch(e) { throw Object.assign(new Error('QQ IMAP operation failed.'),{code:['qq_message_missing','qq_message_limit','qq_source_incomplete','qq_mime_failed','qq_cursor_unavailable'].includes(e?.code)?e.code:e?.authenticationFailed?'qq_auth_failed':/timeout/i.test(String(e?.code||''))?'qq_timeout':'qq_imap_failed'}); }
    finally { client.close(); }
  }
  async function mailbox(client, kind, fn) {
    let path='INBOX';
    if(kind==='sent'){
      const folders=await client.list();
      path=folders.find(f=>f.specialUse==='\\Sent')?.path;
      if(!path)throw new Error('Sent mailbox not discovered.');
    } else if(kind!=='inbox')throw new Error('Unsupported QQ mailbox.');
    const lock=await client.getMailboxLock(path,{readOnly:true});
    try { return await fn(); } finally { lock.release(); }
  }
  function smtp(input) {
    if(!sendEnabled)throw new Error('QQ SMTP is not enabled on this host.');
    const {email,code}=validateQQGrant(input,provider);
    return createTransport({...smtpServer,secure:true,auth:{user:email,pass:code},tls:{minVersion:'TLSv1.2',rejectUnauthorized:true},logger:false,debug:false,connectionTimeout:10000,greetingTimeout:10000,socketTimeout:15000,disableFileAccess:true,disableUrlAccess:true});
  }
  return {
    async verifyRead(grant){ return imap(grant,c=>mailbox(c,'inbox',()=>true)); },
    async verifySend(grant){const t=smtp(grant);try { if(await t.verify()!==true)throw new Error();return true; }catch{throw new Error('QQ SMTP login failed.');}finally{ t.close(); }},
    async list(grant,{kind='inbox',limit=25}={}){
      if(!Number.isInteger(limit)||limit<1||limit>50)throw new Error('Invalid QQ message limit.');
      return imap(grant,c=>mailbox(c,kind,async()=>{
        const n=c.mailbox.exists;
        if(!n)return [];
        const result=[];
        for await(const m of c.fetch(`${Math.max(1,n-limit+1)}:${n}`,{uid:true,envelope:true,internalDate:true,bodyStructure:true})) result.push(row(m));
        return result.reverse();
      }));
    },
    async metadata(grant,{kind='inbox',ids=[]}={}){
      if(!Array.isArray(ids)||ids.length>40||!ids.length||ids.some(id=>!Number.isInteger(id)||id<1||id>0xffffffff))throw Error('invalid_metadata_ids');
      return imap(grant,c=>mailbox(c,kind,async()=>{
        const rows=[];for await(const m of c.fetch([...new Set(ids)].join(','),{uid:true,envelope:true,internalDate:true,bodyStructure:true},{uid:true}))rows.push(row(m));return rows;
      }));
    },
    async capabilities(){return {protocol:2,enabled:sendEnabled,cc:sendEnabled,bcc:sendEnabled,attachments:sendEnabled,maxAttachmentBytes:MAX_ATTACH_BYTES}},
    async increment(grant,cursor){
      return imap(grant,c=>mailbox(c,'inbox',async()=>{
        const validity=String(c.mailbox.uidValidity), next=Number(c.mailbox.uidNext);
        if(!Number.isSafeInteger(next)||next<1||!/^[0-9]+$/.test(validity))throw Object.assign(Error('QQ cursor unavailable'),{code:'qq_cursor_unavailable'});
        if(!cursor||cursor.validity!==validity)return {cursor:{validity,next},count:0,gap:Boolean(cursor)};
        if(next<=cursor.next)return {cursor:{validity,next},count:0};
        const ids=await c.search({uid:cursor.next+':'+(next-1)},{uid:true});
        const found=Array.isArray(ids)?ids.filter(id=>Number.isInteger(id)&&id>=cursor.next&&id<next):[];
        return {cursor:{validity,next},count:new Set(found).size,ids:[...new Set(found)].map(String)};
      }));
    },
    // Reader-specific delta; existing push increment remains unchanged.
    async changes(grant,{kind='inbox',cursor=null,known=[]}={}){
      return imap(grant,c=>mailbox(c,kind,async()=>{
        const validity=String(c.mailbox.uidValidity),next=Number(c.mailbox.uidNext);
        if(!Number.isSafeInteger(next)||next<1||!/^[0-9]+$/.test(validity))throw Object.assign(Error('QQ cursor unavailable'),{code:'qq_cursor_unavailable'});
        const gap=Boolean(cursor&&cursor.validity!==validity), baseline=!cursor||gap;
        const valid=known.filter(id=>Number.isInteger(id)&&id>0&&id<=0xffffffff).slice(0,500);
        const out={cursor:{validity,next},rows:[],removed:gap?valid:[],gap};
        if(baseline){
          const n=c.mailbox.exists;
          if(n)for await(const m of c.fetch(`${Math.max(1,n-24)}:${n}`,{uid:true,envelope:true,internalDate:true,bodyStructure:true}))out.rows.push(row(m));
          return out;
        }
        if(next>cursor.next){
          const ids=await c.search({uid:cursor.next+':'+(next-1)},{uid:true});
          const found=[...new Set(ids)].filter(id=>Number.isInteger(id)&&id>=cursor.next&&id<next);
          // Bound each batch without advancing beyond messages actually retrieved.
          const batch=found.sort((a,b)=>a-b).slice(0,100);
          if(found.length>batch.length)out.cursor.next=batch[batch.length-1]+1;
          if(batch.length)for await(const m of c.fetch(batch.join(','),{uid:true,envelope:true,internalDate:true,bodyStructure:true},{uid:true}))out.rows.push(row(m));
        }
        if(valid.length){
          const present=new Set(await c.search({uid:valid.join(',')},{uid:true}));
          out.removed=valid.filter(id=>!present.has(id));
        }
        return out;
      }));
    },
    async read(grant,{kind='inbox',uid,attachment}={}){
      if(!Number.isInteger(uid)||uid<=0||uid>0xffffffff)throw new Error('Invalid QQ message ID.');
      return imap(grant,c=>mailbox(c,kind,async()=>{
        const max=6*1024*1024;
        const m=await c.fetchOne(uid,{uid:true,size:true,envelope:true,internalDate:true,bodyStructure:true},{uid:true});
        if(!m)throw Object.assign(Error('QQ message not found'),{code:'qq_message_missing'});
        if(!Number.isInteger(m.size)||m.size<1||m.size>max)throw Object.assign(Error('QQ message size limit'),{code:'qq_message_limit'});
        // IMAP BODY.PEEK[] source avoids multipart-part download ambiguity.
        const raw=await c.fetchOne(uid,{source:true},{uid:true});
        const source=raw?.source;
        if(!Buffer.isBuffer(source)||!source.length||source.length>max||source.length<m.size)throw Object.assign(Error('QQ incomplete source'),{code:'qq_source_incomplete'});
        let p;
        try{p=await simpleParser(source,{skipHtmlToText:false,skipTextToHtml:true,skipImageLinks:true})}
        catch{throw Object.assign(Error('QQ MIME parsing failed'),{code:'qq_mime_failed'})}
        if(attachment!==undefined){
          const a=Number.isInteger(attachment)&&attachment>=0?p.attachments[attachment]:null;
          if(!Buffer.isBuffer(a?.content)||a.content.length>2*1024*1024)throw new Error('Attachment unavailable.');
          return {name:string(a.filename,300),data:a.content.toString('base64')};
        }
        // Keep text and HTML separately; only the browser's inert renderer may display HTML.
        const inlineImages=[];let imageBytes=0;
        for(const a of p.attachments||[]){
          const mime=String(a.contentType||'').toLowerCase(),cid=String(a.cid||'').replace(/^<|>$/g,'');
          if(!parsedAttachment(a,0).inline)continue;
          if(!cid||cid.length>300||!/^image\/(png|jpeg|gif|webp)$/.test(mime)||!Buffer.isBuffer(a.content)||!a.content.length||a.content.length>256*1024||imageBytes+a.content.length>512*1024||inlineImages.length>=12)continue;
          imageBytes+=a.content.length;inlineImages.push({cid,mime,data:a.content.toString('base64')});
        }
        return {...row(m),to:addresses(m.envelope?.to)||addresses(p.to?.value),cc:addresses(m.envelope?.cc)||addresses(p.cc?.value),
          text:string(p.text,200000),html:typeof p.html==='string'?p.html.slice(0,500000):'',inlineImages,
          attachments:(p.attachments||[]).map(parsedAttachment).filter(a=>!a.inline),inlineAttachments:(p.attachments||[]).map(parsedAttachment).filter(a=>a.inline),hasAttachments:(p.attachments||[]).map(parsedAttachment).some(a=>!a.inline),attachmentMetadataVersion:1};
      }));
    },
    async sendV2(grant,input,{maxAttachmentBytes=MAX_ATTACH_BYTES}={}){
      const {email}=validateQQGrant(grant,provider),out=validateOutgoing(input,{email,provider,maxAttachmentBytes});
      const mime=buildMime(out),recipients=[...new Set([out.to,out.cc,out.bcc].filter(Boolean).join(',').split(',').map(x=>x.trim().toLowerCase()))];
      const t=smtp(grant);let r;
      try{r=await t.sendMail({envelope:{from:email,to:recipients},raw:mime.raw,messageId:mime.messageId})}finally{t.close()}
      const accepted=new Set((r?.accepted||[]).map(a=>String(a).toLowerCase()));
      const all=recipients.every(a=>accepted.has(a));const group=x=>!x||x.split(',').every(a=>accepted.has(a.trim().toLowerCase()));
      // Never block SMTP acceptance on an IMAP Sent lookup.
      const sentRecordConfirmed=false;
      return {protocol:2,status:all?'accepted':'partial',provider:provider+'-smtp',from:email,messageId:mime.messageId,submittedAt:mime.date.toISOString(),toAccepted:group(out.to),ccAccepted:group(out.cc),bccAccepted:group(out.bcc),attachmentsAccepted:all,sentRecordConfirmed};
    },
    async sendStatus(grant,{messageId}={}){
      validateQQGrant(grant,provider);
      if(typeof messageId!=='string'||!/^<[a-f0-9-]{36}@[a-z0-9.-]+>$/i.test(messageId))throw Error('invalid_message_id');
      const found=await imap(grant,c=>mailbox(c,'sent',async()=>{const ids=await c.search({header:{'Message-ID':messageId}},{uid:true});return Array.isArray(ids)&&ids.length>0;}));
      return {messageId,sentRecordConfirmed:found};
    },
    async send(grant,{to,subject,text}={}){
      if(!validAddress(to)||typeof subject!=='string'||!subject.trim()||subject.length>240||/[\r\n]/.test(subject)||typeof text!=='string'||text.length>200000)throw new Error('Invalid QQ outgoing message.');
      const {email}=validateQQGrant(grant,provider);
      const t=smtp(grant);
      try {
        const r=await t.sendMail({from:email,to,subject,text});
        if(!r.accepted?.some(v=>typeof v==='string'&&v.toLowerCase()===to.toLowerCase()))throw new Error();
        return {status:'accepted',provider:provider+'-smtp'};
      } catch { throw new Error('QQ SMTP did not confirm acceptance. Check Sent before retrying.'); }
      finally { t.close(); }
    }
  };
}
