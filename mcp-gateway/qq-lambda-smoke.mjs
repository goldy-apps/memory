// Inert by default. Optional one-off Render build probe: no mailbox data, no send.
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

if(process.env.GOLDY_QQ_LAMBDA_SMOKE==='true'){
 const {GOLDY_QQ_LAMBDA_ARN:arn,GOLDY_QQ_AWS_ACCESS_KEY_ID:accessKeyId,GOLDY_QQ_AWS_SECRET_ACCESS_KEY:secretAccessKey,GOLDY_QQ_AWS_SESSION_TOKEN:sessionToken}=process.env;
 let code='CONFIG_INVALID';
 if(/^arn:aws:lambda:ap-southeast-2:\d{12}:function:goldy-qq-connection-test:qq-mail$/.test(arn||'')&&accessKeyId&&secretAccessKey){
  const client=new LambdaClient({region:'ap-southeast-2',maxAttempts:1,credentials:{accessKeyId,secretAccessKey,...(sessionToken?{sessionToken}:{})}});
  try{
   const r=await client.send(new InvokeCommand({FunctionName:arn,InvocationType:'RequestResponse',Payload:Buffer.from('{"op":"smoke_noop"}')}),{abortSignal:AbortSignal.timeout(17000)});
   const body=JSON.parse(Buffer.from(r.Payload||[]).toString('utf8'));
   code=!r.FunctionError&&r.StatusCode===200&&body?.ok===false&&body?.error==='unsupported_operation'?'PASSED':'UNEXPECTED_RESPONSE';
  }catch(e){
   const failure=e?.name||'';
   code=['AccessDeniedException','InvalidSignatureException','UnrecognizedClientException','ResourceNotFoundException','AbortError','TimeoutError'].includes(failure)?failure:'REQUEST_FAILED';
  }finally{client.destroy();}
 }
 console.log('GOLDY_QQ_LAMBDA_SMOKE:'+code);
 if(code!=='PASSED')process.exitCode=1;
}
