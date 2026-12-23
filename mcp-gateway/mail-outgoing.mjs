import {randomUUID} from 'node:crypto';
import {validSendId,stableMessageId} from './mail-send-ledger.mjs';
// Base64 + encrypted Tencent relay overhead must stay below 4 MiB clear relay cap.
import {LARGE_ATTACH_BYTES} from './mail-chunk-pull.mjs';
export const MAX_ATTACH_BYTES=2*1024*1024, MAX_SEND_JSON=3*1024*1024;
const address=s=>typeof s==='string'&&s.length<=254&&/^[A-Za-z0-9_+.!#$%&'*+/=?^\x60{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s);
function recipients(x,required=false){
 if(x==null||x===''){if(required)throw Error('invalid_recipient');return []}
 if(typeof x!=='string')throw Error('invalid_recipient');
 const rows=x.split(',').map(s=>s.trim());if(rows.length>30||rows.some(s=>!address(s)))throw Error('invalid_recipient');return [...new Map(rows.map(s=>[s.toLowerCase(),s])).values()];
}
export function validateOutgoing(input,{email,provider,maxAttachmentBytes=MAX_ATTACH_BYTES}){
 if(!address(email)||input?.provider!==provider||String(input?.expectedFrom||'').toLowerCase()!==email.toLowerCase())throw Error('account_mismatch');
 if(!validSendId(input?.sendId))throw Error('invalid_send_id');
 const to=recipients(input.to,true),cc=recipients(input.cc),bcc=recipients(input.bcc);
 if(new Set([...to,...cc,...bcc].map(x=>x.toLowerCase())).size>30)throw Error('recipient_limit');
 if(typeof input.subject!=='string'||input.subject.length>240||/[\r\n\x00]/.test(input.subject)||typeof input.text!=='string'||Buffer.byteLength(input.text)>200000)throw Error('invalid_message');
 if(!Array.isArray(input.attachments??[])||(input.attachments||[]).length>20)throw Error('attachment_limit');
 let total=0;
 const attachments=(input.attachments||[]).map(a=>{
  if(typeof a?.name!=='string'||!a.name||a.name.length>300||/[\r\n\x00]/.test(a.name)||typeof a.contentBase64!=='string'||a.contentBase64.length>Math.ceil(Math.min(maxAttachmentBytes,LARGE_ATTACH_BYTES)/3)*4||a.contentBase64.length%4!==0||/[^A-Za-z0-9+/=]/.test(a.contentBase64)||!Number.isSafeInteger(a.size)||a.size<0)throw Error('invalid_attachment');
  const content=Buffer.from(a.contentBase64,'base64');
  if(content.length!==a.size||content.toString('base64')!==a.contentBase64||(total+=content.length)>Math.min(maxAttachmentBytes,LARGE_ATTACH_BYTES))throw Error('attachment_limit');
  const type=/^[\w.+-]+\/[\w.+-]+$/.test(a.type||'')?a.type:'application/octet-stream';
  return {name:a.name,size:a.size,type,contentBase64:a.contentBase64};
 });
 return {provider,expectedFrom:email,sendId:input.sendId.toLowerCase(),to:to.join(', '),cc:cc.join(', '),bcc:bcc.join(', '),subject:input.subject,text:input.text,attachments};
}
const b64=s=>Buffer.from(s).toString('base64').replace(/.{1,76}/g,'$&\r\n').trimEnd();
const encoded=s=>Array.from(s).reduce((rows,c)=>{let prior=rows.at(-1)||'';if(Buffer.byteLength(prior+c)>42)rows.push(c);else if(rows.length)rows[rows.length-1]+=c;else rows.push(c);return rows},[]).map(v=>'=?UTF-8?B?'+Buffer.from(v).toString('base64')+'?=').join('\r\n ');
export function buildMime(input,{date=new Date(),messageId=stableMessageId(input.sendId,input.expectedFrom),includeBcc=false}={}){
 const boundary='goldy-'+randomUUID();
 const headers=['From: '+input.expectedFrom,'To: '+input.to,...(input.cc?['Cc: '+input.cc]:[]),...(includeBcc&&input.bcc?['Bcc: '+input.bcc]:[]),'Subject: '+encoded(input.subject),'Date: '+date.toUTCString(),'Message-ID: '+messageId,'MIME-Version: 1.0'];
 const text=['Content-Type: text/plain; charset=UTF-8','Content-Transfer-Encoding: base64','',b64(input.text)];
 if(!input.attachments.length)return {raw:Buffer.from([...headers,...text,''].join('\r\n')),messageId,date};
 const parts=[...headers,'Content-Type: multipart/mixed; boundary="'+boundary+'"','','--'+boundary,...text];
 for(const a of input.attachments){
  const filename=encodeURIComponent(a.name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16));
  parts.push('--'+boundary,'Content-Type: '+a.type,'Content-Disposition: attachment; filename*=UTF-8\'\''+filename,'Content-Transfer-Encoding: base64','',a.contentBase64.replace(/.{1,76}/g,'$&\r\n').trimEnd());
 }
 parts.push('--'+boundary+'--','');return {raw:Buffer.from(parts.join('\r\n')),messageId,date};
}
