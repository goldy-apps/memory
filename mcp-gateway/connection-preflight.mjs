// Goldy Apps MCP connection preflight. GET only; no credentials, writes or keep-alive.
export async function probe({fetcher=globalThis.fetch,wait=ms=>new Promise(r=>setTimeout(r,ms)),timeout=ms=>AbortSignal.timeout(ms)}={}){
 const url='https://goldy-apps-mcp.onrender.com/healthz';
 const delays=[0,2000,4000,8000,12000];
 let last='unavailable';
 for(let i=0;i<delays.length;i++){
  if(delays[i])await wait(delays[i]);
  try{
   const r=await fetcher(url,{method:'GET',redirect:'error',cache:'no-store',signal:timeout(15000),headers:{Accept:'application/json'}});
   if(!r.ok){last='http-'+r.status;if(![429,502,503,504].includes(r.status))break;continue}
   const body=await r.json();
   if(body?.service!=='Goldy Apps MCP')return {reachable:true,usable:false,state:'unexpected-service',attempts:i+1};
   // A process health response does not establish valid OAuth or actual Drive access.
   const state=body.authorization==='locked'?'authorization-locked':body.authorization==='configured_unverified'?'authorization-unverified':'requires-end-to-end-verification';
   return {reachable:true,usable:false,state,attempts:i+1,version:typeof body.version==='string'?body.version:null};
  }catch{last='connection-unavailable'}
 }
 return {reachable:false,usable:false,state:last};
}
if(process.argv[1]&&import.meta.url===new URL('file:'+process.argv[1]).href){
 const result=await probe();
 console.log(JSON.stringify(result));
 if(!result.reachable)process.exitCode=1;
}
