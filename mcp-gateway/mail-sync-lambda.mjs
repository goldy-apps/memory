// Private scheduled Lambda handler, not a public HTTP endpoint. No Render dependency.
import {initializeMailSync} from './mail-sync-runtime.mjs';
export async function handler(event){
 if(event?.source!=='aws.events'&&event?.source!=='goldy.mail.scheduler')throw Error('invalid_schedule');
 const sync=await initializeMailSync(process.env,{worker:true});
 if(!sync)throw Error('background_disabled');
 return sync.run();
}
