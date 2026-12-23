import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
export const PULL_ORIGIN='https://goldy-apps-mcp.onrender.com';
export const CHUNK_BYTES=256*1024, LARGE_ATTACH_BYTES=10*1024*1024, LARGE_JSON_BYTES=15*1024*1024;
const MAX_STAGE=2, stages=new Map();
const sha=b=>createHash('sha256').update(b).digest('hex');
const aad=(token,index)=>Buffer.from(token+':'+index);
export function stageMailPayload(input,{now=Date.now}={}){
 for(const [k,v] of stages)if(v.expires<now())stages.delete(k);
 if(stages.size>=MAX_STAGE)throw Error('relay_stage_busy');
 const raw=Buffer.from(JSON.stringify(input));if(raw.length>LARGE_JSON_BYTES)throw Error('relay_stage_limit');
 const token=randomBytes(32).toString('hex'),key=randomBytes(32),parts=[];
 for(let index=0;index<Math.ceil(raw.length/CHUNK_BYTES);index++){
  const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv);cipher.setAAD(aad(token,index));
  const bytes=Buffer.concat([cipher.update(raw.subarray(index*CHUNK_BYTES,(index+1)*CHUNK_BYTES)),cipher.final()]);
  parts.push(Buffer.concat([iv,cipher.getAuthTag(),bytes]));
 }
 stages.set(token,{parts,reads:new Map(),expires:now()+120000});
 return {descriptor:{version:1,token,key:key.toString('hex'),count:parts.length,length:raw.length,sha256:sha(raw)},release:()=>stages.delete(token)};
}
export function readStageChunk(token,index,now=Date.now()){
 if(!/^[a-f0-9]{64}$/.test(token)||!Number.isSafeInteger(index)||index<0)return null;
 const s=stages.get(token);if(!s)return null;if(s.expires<now){stages.delete(token);return null;}if(!s.parts[index]||(s.reads.get(index)||0)>=2)return null;s.reads.set(index,(s.reads.get(index)||0)+1);return s.parts[index];
}
export async function pullMailPayload(d,{fetcher=fetch}={}){
 if(d?.version!==1||!(/^[a-f0-9]{64}$/).test(d.token)||!(/^[a-f0-9]{64}$/).test(d.key)||!(/^[a-f0-9]{64}$/).test(d.sha256)||!Number.isSafeInteger(d.length)||d.length<1||d.length>LARGE_JSON_BYTES||d.count!==Math.ceil(d.length/CHUNK_BYTES))throw Error('relay_stage_invalid');
 const parts=[],key=Buffer.from(d.key,'hex');
 // Four independent authenticated reads at once; no instance affinity on SCF.
 for(let i=0;i<d.count;i+=4){
  const result=await Promise.all(Array.from({length:Math.min(4,d.count-i)},async(_,j)=>{
   const index=i+j,r=await fetcher(PULL_ORIGIN+'/mail/relay-chunk/'+index,{headers:{Authorization:'Bearer '+d.token},redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000)});
   if(!r.ok)throw Error('relay_stage_missing');
   const expected=Math.min(CHUNK_BYTES,d.length-index*CHUNK_BYTES)+28;
   if(Number(r.headers.get('content-length'))!==expected)throw Error('relay_chunk_length');
   const reader=r.body.getReader();let total=0,blocks=[];try{while(true){const x=await reader.read();if(x.done)break;total+=x.value.length;if(total>expected)throw Error('relay_chunk_length');blocks.push(Buffer.from(x.value));}}finally{await reader.cancel().catch(()=>{})}
   const b=Buffer.concat(blocks);if(b.length!==expected)throw Error('relay_chunk_length');
   const decipher=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));decipher.setAAD(aad(d.token,index));decipher.setAuthTag(b.subarray(12,28));return Buffer.concat([decipher.update(b.subarray(28)),decipher.final()]);
  }));parts.push(...result);
 }
 const raw=Buffer.concat(parts);if(raw.length!==d.length||sha(raw)!==d.sha256)throw Error('relay_integrity');return JSON.parse(raw.toString('utf8'));
}
