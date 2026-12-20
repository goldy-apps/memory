// Inert by default. Optional one-off Render build probe: no mailbox data, no send.
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';

if(process.env.GOLDY_QQ_LAMBDA_FORMAT_ONLY==='true'){
 const id=String(process.env.GOLDY_QQ_AWS_ACCESS_KEY_ID||'').trim(), secret=String((process.env.GOLDY_QQ_AWS_SECRET_V2??process.env.GOLDY_QQ_AWS_SECRET_ACCESS_KEY)||'').trim();
 const idOk=/^(AKIA|ASIA)[A-Z0-9]{16}$/.test(id), secretOk=/^[A-Za-z0-9/+]{40}$/.test(secret);
 const enc=String(process.env.GOLDY_QQ_ENCRYPTION_KEY||'').trim();
 const envGroupComparison=!!secret&&!!enc&&secret===enc;
 console.log('GOLDY_QQ_FORMAT_SAFE:'+JSON.stringify({idOk,secretOk,idLength:id.length,secretLength:secret.length,sameAsEncryptionValue:envGroupComparison}));
}else if(process.env.GOLDY_QQ_LAMBDA_SMOKE==='true'){
 const env=name=>String(process.env[name]||'').trim();
 const arn=env('GOLDY_QQ_LAMBDA_ARN'),accessKeyId=env('GOLDY_QQ_AWS_ACCESS_KEY_ID'),secretAccessKey=env(process.env.GOLDY_QQ_AWS_SECRET_V2!==undefined?'GOLDY_QQ_AWS_SECRET_V2':'GOLDY_QQ_AWS_SECRET_ACCESS_KEY'),sessionToken=env('GOLDY_QQ_AWS_SESSION_TOKEN');
 const formatOk=/^(AKIA|ASIA)[A-Z0-9]{16}$/.test(accessKeyId)&&/^[A-Za-z0-9/+]{40}$/.test(secretAccessKey);
 if(!formatOk)console.log('GOLDY_QQ_LAMBDA_SMOKE:KEY_FORMAT_INVALID');
 let code='CONFIG_INVALID';
 if(/^arn:aws:lambda:ap-southeast-2:\d{12}:function:goldy-qq-connection-test:qq-mail$/.test(arn||'')&&formatOk){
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
