import {createHash,createHmac,timingSafeEqual,hkdfSync} from 'node:crypto';
import {relayKey} from './mail-relay-envelope.mjs';
export const executionDigest=(provider,op,email,input)=>createHash('sha256').update(JSON.stringify([provider,op,email.toLowerCase(),input])).digest('hex');
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const valid=t=>t&&['ali','qq'].includes(t.provider)&&hex(t.rowKey)&&hex(t.nonce)&&hex(t.digest)&&Number.isSafeInteger(t.expires);
const wire=t=>JSON.stringify(['goldy-mail-relay-execution-v1',t.provider,t.rowKey,t.nonce,t.digest,t.expires]);
function mac(key,t){const k=hkdfSync('sha256',relayKey(key),Buffer.from('goldy-mail-relay-execution-v1'),Buffer.from('redeem'),32);return createHmac('sha256',k).update(wire(t)).digest('hex');}
export function signExecution(key,t){if(!valid(t))throw Error('invalid_execution_ticket');return {...t,proof:mac(key,t)};}
export function verifyExecution(key,t,now=Date.now()){try{return valid(t)&&hex(t.proof)&&t.expires>=now&&t.expires<=now+120000&&timingSafeEqual(Buffer.from(mac(key,t),'hex'),Buffer.from(t.proof,'hex'));}catch{return false}}
export const EXECUTION_URL='https://goldy-apps-mcp.onrender.com/mail/relay-execution/redeem';
export function createRedeemer(key,fetcher=fetch){
 return async(ticket,provider,op,email,input)=>{
  if(!verifyExecution(key,ticket)||ticket.provider!==provider||ticket.digest!==executionDigest(provider,op,email,input))return false;
  try{const r=await fetcher(EXECUTION_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(ticket),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});if(r.status!==200)return false;const text=await r.text();return text.length<128&&JSON.parse(text).redeemed===true;}catch{return false}
 };
}
