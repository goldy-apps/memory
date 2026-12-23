// One-deploy build-only smoke. Remove this file and its npm check hook after verification.
import {fileURLToPath} from 'node:url';
import {makeCamCall,createTencentInvoke} from './tencent-mail-client.mjs';
const TARGET='https://1312579827-2lsl2uvw9n.ap-guangzhou.tencentscf.com/';
export async function runReadonlyProbe(env=process.env,fetcher=fetch){
 const result={status:'FAIL',reason:'unknown',protocol2:false,enabled:false,cc:false,bcc:false,attachments:false};
 try{
  if(String(env.GOLDY_TENCENT_SCF_URL||'').replace(/\/$/,'')===TARGET.slice(0,-1))return {...result,reason:'production_url_equals_test_url'};
  const secretId=String(env.GOLDY_TENCENT_SCF_SECRET_ID||'').trim(),secretKey=String(env.GOLDY_TENCENT_SCF_SECRET_KEY||'').trim(),uin=String(env.GOLDY_TENCENT_SCF_UIN||'').trim();
  if(!secretId||!secretKey||!uin||!env.GOLDY_TENCENT_MAIL_RELAY_KEY)return {...result,reason:'missing_config'};
  const call=makeCamCall({url:TARGET,secretId,secretKey,uin,fetcher});
  const invoke=createTencentInvoke({invokeFrame:call,key:env.GOLDY_TENCENT_MAIL_RELAY_KEY});
  // The candidate capabilities method returns static flags; it never calls IMAP/SMTP.
  // Grant is synthetic and never used to log in, query a mailbox or send an email.
  const r=await invoke('qq','capabilities',{email:'00000000000000000000@qq.com',code:'SyntheticCapabilityProbe000'}, {});
  const flags={protocol2:r?.protocol===2,enabled:r?.enabled===true,cc:r?.cc===true,bcc:r?.bcc===true,attachments:r?.attachments===true};
  return {...result,...flags,status:Object.values(flags).every(Boolean)?'PASS':'FAIL',reason:Object.values(flags).every(Boolean)?'none':'unexpected_capabilities'};
 }catch(e){const c=String(e?.code||'');return {...result,reason:['lambda_transport','lambda_timeout','lambda_response','unsupported_operation'].includes(c)?c:'probe_failed'};}
}
if(process.argv[1]===fileURLToPath(import.meta.url))console.log('GOLDY_TENCENT_V2_READONLY_PROBE:'+JSON.stringify(await runReadonlyProbe()));
