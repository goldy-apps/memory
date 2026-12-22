// Private application-level encrypted request and response. SCF execution summaries
// may retain RetMsg; only ciphertext and public correlation metadata leave this envelope.
import {createCipheriv,createDecipheriv,randomBytes,hkdfSync} from 'node:crypto';
const MAX=4*1024*1024,WINDOW=90000;
const keyRegex=/^[0-9a-f]{64}$/i;
const idRegex=/^[A-Za-z0-9_-]{22}$/;
export function relayKey(raw){if(typeof raw!=='string'||!keyRegex.test(raw))throw Error('relay_key_invalid');return Buffer.from(raw,'hex')}
const directional=(master,kind)=>Buffer.from(hkdfSync('sha256',master,Buffer.from('goldy-mail-relay-v1'),Buffer.from(kind),32));
const aad=(kind,id,ts)=>Buffer.from(JSON.stringify(['goldy-mail-relay-v1',kind,id,ts]));
const bad=()=>Error('relay_envelope_invalid');
function check(kind,id,ts,now){if(!['request','response'].includes(kind)||!idRegex.test(id)||!Number.isSafeInteger(ts)||Math.abs(now-ts)>WINDOW)throw bad()}
export function seal(master,kind,payload,{id=randomBytes(16).toString('base64url'),ts=Date.now()}={}){
 check(kind,id,ts,Date.now());const clear=Buffer.from(JSON.stringify(payload));if(clear.length>MAX)throw bad();
 const iv=randomBytes(12),c=createCipheriv('aes-256-gcm',directional(master,kind),iv);c.setAAD(aad(kind,id,ts));
 const data=Buffer.concat([c.update(clear),c.final()]);
 return {v:1,id,ts,iv:iv.toString('base64url'),ct:data.toString('base64url'),tag:c.getAuthTag().toString('base64url')};
}
export function open(master,kind,frame,{expectId,now=Date.now()}={}){
 if(!frame||frame.v!==1||typeof frame.id!=='string'||typeof frame.ct!=='string'||frame.ct.length>Math.ceil(MAX*4/3)+4||! /^[A-Za-z0-9_-]*$/.test(frame.ct)||! /^[A-Za-z0-9_-]{16}$/.test(frame.iv||'')||! /^[A-Za-z0-9_-]{22}$/.test(frame.tag||''))throw bad();
 check(kind,frame.id,frame.ts,now);if(expectId&&expectId!==frame.id)throw bad();
 try{const c=createDecipheriv('aes-256-gcm',directional(master,kind),Buffer.from(frame.iv,'base64url'));c.setAAD(aad(kind,frame.id,frame.ts));c.setAuthTag(Buffer.from(frame.tag,'base64url'));return JSON.parse(Buffer.concat([c.update(Buffer.from(frame.ct,'base64url')),c.final()]).toString('utf8'))}catch{throw bad()}
}
