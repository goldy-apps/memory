import test from 'node:test';
import assert from 'node:assert/strict';
import {mimeParts,gmailMetadataQuery,parsedAttachment} from './mail-mime.mjs';
import {validateOutgoing,buildMime} from './mail-outgoing.mjs';
import {createQQTransport} from './qq-mail.mjs';
import {dispatchMailV2} from './tencent-mail-dispatch-v2.mjs';
import {createMailLinkFlow} from './mail-oauth.mjs';
import {GMAIL_READ_SCOPE,GMAIL_SEND_SCOPE} from './mail-grants.mjs';

function mockDb(){const rows=new Map();const snapshot=k=>({exists:rows.has(k),data:()=>rows.get(k)});return {collection:()=>({doc:k=>({key:k,get:async()=>snapshot(k),set:async(v)=>rows.set(k,{...rows.get(k),...v})})}),runTransaction:async fn=>fn({get:async r=>snapshot(r.key),set:(r,v)=>rows.set(r.key,v)})};}
const original='Hello, Goldy!\nThis is the original English. 中文';
const sample=(provider,email)=>({provider,sendId:'12345678-1234-4234-8234-123456789abc',expectedFrom:email,to:'to@example.com',cc:'cc@example.com',bcc:'bcc@example.com',subject:'English 原文',text:original,attachments:[{name:'receipt.pdf',type:'application/pdf',size:3,contentBase64:'YWJj'}]});
test('Gmail partial MIME fields omit all body.data; unopened mixed/related classification',()=>{
 const q=new URLSearchParams(gmailMetadataQuery());assert.equal(q.get('format'),'full');assert(!q.get('fields').includes('data'));
 const x=mimeParts({mimeType:'multipart/mixed',parts:[{mimeType:'multipart/related',parts:[{mimeType:'text/html'},{mimeType:'image/png',filename:'logo.png',headers:[{name:'Content-ID',value:'<logo>'}]}]},{mimeType:'application/pdf',filename:'receipt.pdf',body:{size:3,attachmentId:'abc'}}]});
 assert.equal(x.attachmentMetadataVersion,1);assert.equal(x.hasAttachments,true);assert.equal(x.attachments[0].name,'receipt.pdf');assert.equal(x.inlineAttachments[0].name,'logo.png');
 assert.equal(mimeParts({mimeType:'multipart/mixed'}).attachmentMetadataVersion,undefined);
});
test('IMAP QQ/Ali MIME classification; explicit attachment wins over CID; inline logo alone false',()=>{
 const logo={type:'image/png',id:'logo',disposition:'inline',dispositionParameters:{filename:'logo.png'}};
 assert.equal(mimeParts({type:'multipart/related',childNodes:[logo]},'imap').hasAttachments,false);
 const x=mimeParts({type:'multipart/mixed',childNodes:[logo,{...logo,disposition:'attachment'}]},'imap');assert.equal(x.attachments.length,1);
 assert.equal(parsedAttachment({filename:'logo',cid:'logo',contentType:'image/png',related:true},0).inline,true);
 assert.equal(parsedAttachment({filename:'logo',cid:'logo',contentDisposition:'attachment',related:true},1).inline,false);
});
test('outgoing MIME original bytes, zero-byte allowed, reject corruption/account mismatch/header injection',()=>{
 let input=sample('gmail','me@example.com');let x=validateOutgoing(input,{provider:'gmail',email:input.expectedFrom});
 const r=buildMime(x,{includeBcc:true});assert(r.raw.toString().includes('Bcc: bcc@example.com'));assert(r.raw.toString().includes(Buffer.from(original).toString('base64')));assert(r.raw.toString().includes('YWJj'));
 assert.throws(()=>validateOutgoing({...input,expectedFrom:'other@example.com'},{provider:'gmail',email:input.expectedFrom}));
 assert.throws(()=>validateOutgoing({...input,attachments:[{...input.attachments[0],contentBase64:''}]},{provider:'gmail',email:input.expectedFrom}));
 assert.throws(()=>validateOutgoing({...input,subject:'bad\r\nBcc: other@example.com'},{provider:'gmail',email:input.expectedFrom}));
 assert.equal(validateOutgoing({...input,attachments:[{name:'empty.txt',size:0,contentBase64:''}]},{provider:'gmail',email:input.expectedFrom}).attachments.length,1);
});
for(const [provider,email] of [['qq','12345@qq.com'],['ali','me@goldyai.top']])test(provider+' SMTP mock: actual envelope all recipients, private BCC, original, Sent verification, no resend',async()=>{
 let sent=[],partial=false,stored=true;
 const ImapFlow=class{on(){} async connect(){} close(){} async list(){return [{specialUse:'\\Sent',path:'Sent'}]} async getMailboxLock(){return {release(){}}} async search(){return stored?[3]:[]}};
 const t=createQQTransport({provider,sendEnabled:true,ImapFlow,simpleParser:async()=>({}),createTransport:()=>({async sendMail(r){sent.push(r);return {accepted:partial?r.envelope.to.slice(0,1):r.envelope.to}},close(){}})});
 const grant={email,code:'syntheticTestCode123'},input=sample(provider,email);
 const r=await dispatchMailV2(t,'send_v2',grant,input);
 assert.equal(r.value.status,'accepted');assert.equal(r.value.sentRecordConfirmed,false);assert.equal((await t.sendStatus(grant,{messageId:r.value.messageId})).sentRecordConfirmed,true);assert.equal(r.value.from,email);assert.equal(sent.length,1);assert.equal(sent[0].envelope.to.length,3);assert(!sent[0].raw.toString().includes('Bcc:'));assert(sent[0].raw.toString().includes(Buffer.from(original).toString('base64')));assert(Number.isFinite(Date.parse(r.value.submittedAt)));
 partial=true;const p=await t.sendV2(grant,input);assert.equal(p.status,'partial');assert.equal(p.bccAccepted,false);assert.equal(sent.length,2);
 partial=false;stored=false;const u=await t.sendV2(grant,input);assert.equal(u.sentRecordConfirmed,false);assert.equal(sent.length,3);
});
test('Gmail fake API: read-only blocked, exact account, original raw with cc/bcc/attachment, sent label',async()=>{
 let grant={status:'active',email:'me@example.com',refreshToken:'refresh-token',scope:GMAIL_READ_SCOPE},sent=[];
 const flow=createMailLinkFlow({db:mockDb(),store:{get:async()=>grant,save:async()=>{}},verifyIdentity:async()=>({uid:'u',emailVerified:true}),clientId:'x',clientSecret:'x',origin:'https://gateway.test',fetcher:async(url,options)=>{
 const u=String(url);let d;
 if(u.includes('oauth2.googleapis.com/token'))d={access_token:'access-token',expires_in:3600};
 else if(u.endsWith('/profile'))d={emailAddress:grant.email};
 else if(u.endsWith('/messages/send')){sent.push(JSON.parse(options.body));d={id:'abcdefgh123',labelIds:['SENT']};}
 else throw Error(u);
 return {ok:true,status:200,text:async()=>JSON.stringify(d)};
 }});
 const bearer='Bearer token-test-0123456789012345',input=sample('gmail',grant.email);
 assert.equal((await flow.sendCapabilities(bearer)).body.authorizationRequired,true);
 assert.equal((await flow.send(bearer,input)).status,403);assert.equal(sent.length,0);
 grant.scope=GMAIL_READ_SCOPE+' '+GMAIL_SEND_SCOPE;
 const r=await flow.send(bearer,input);assert.equal(r.status,200);assert.equal(r.body.sentRecordConfirmed,true);
 const raw=Buffer.from(sent[0].raw,'base64url').toString();assert(raw.includes('Bcc: bcc@example.com'));assert(raw.includes('Cc: cc@example.com'));assert(raw.includes(Buffer.from(original).toString('base64')));assert(raw.includes('YWJj'));assert.equal(sent.length,1);
 assert.equal((await flow.send(bearer,{...input,expectedFrom:'wrong@example.com'})).status,400);assert.equal(sent.length,1);
 const replay=await flow.send(bearer,input);assert.equal(replay.body.messageId,r.body.messageId);assert.equal(sent.length,1);
});
