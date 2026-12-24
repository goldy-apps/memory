// Local browser inference; only runtime and model resources are fetched.
import {pipeline,env} from 'https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/dist/transformers.min.js';
env.allowLocalModels=false;env.allowRemoteModels=true;env.useBrowserCache=true;
let model;
self.onmessage=async({data})=>{
 if(data?.type!=='transcribe'||!Number.isSafeInteger(data.id)||!(data.audio instanceof Float32Array)||!data.audio.length)return;
 const id=data.id;
 try{
  if(!model)model=pipeline('automatic-speech-recognition','Xenova/whisper-tiny',{revision:'5332fcc35e32a33b86612b9a57a89be7906102b1',quantized:true,progress_callback:p=>{if(p.status==='progress'&&Number.isFinite(p.progress))self.postMessage({id,type:'download',progress:Math.round(p.progress)})}}).catch(e=>{model=null;throw e});
  const engine=await model;self.postMessage({id,type:'inference'});
  const result=await engine(data.audio,{task:'transcribe',chunk_length_s:30,stride_length_s:5});
  self.postMessage({id,type:'result',text:typeof result?.text==='string'?result.text.trim():''});
 }catch{self.postMessage({id,type:'error'})}
};
