import {pullMailPayload,LARGE_ATTACH_BYTES} from './mail-chunk-pull.mjs';
// Call only inside the existing CAM-authenticated, envelope-opened, replay-protected
// SCF dispatch. This module does not expose an HTTP endpoint or handle credentials.
export async function dispatchMailV2(transport,op,grant,input){
 if(op==='send')return {ok:false,error:'unsupported_operation'}; // HTTP legacy is normalized at gateway before ledger claim.
 if(!['metadata','capabilities','send_v2','send_status','send_pull_v1'].includes(op))return undefined;
 try{
  const value=op==='send_pull_v1'?await transport.sendV2(grant,await pullMailPayload(input),{maxAttachmentBytes:LARGE_ATTACH_BYTES}):op==='metadata'?await transport.metadata(grant,input):op==='capabilities'?{...await transport.capabilities(),chunkPullProtocol:1,maxAttachmentBytes:LARGE_ATTACH_BYTES}:op==='send_status'?await transport.sendStatus(grant,input):await transport.sendV2(grant,input);
  return {ok:true,value};
 }catch(e){return {ok:false,error:['send_v2','send_pull_v1'].includes(op)?'send_not_confirmed':'qq_operation_failed'};}
}
