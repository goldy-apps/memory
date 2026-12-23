// Provider metadata only: never infer attachments from body strings or attachmentId alone.
const clean=(x,n)=>String(x??'').slice(0,n);
function header(p,k){return (p?.headers||[]).find(h=>String(h.name).toLowerCase()===k)?.value||''}
export function mimeParts(root,kind='gmail'){
 const out=[];let count=0,complete=!!root;
 function walk(p,related=false,depth=0){
  if(!p||depth>14||++count>500){complete=false;return;}
  const type=clean(p.mimeType||p.type,120).toLowerCase();
  const disp=clean(kind==='gmail'?header(p,'content-disposition'):p.disposition,100).toLowerCase();
  const cid=clean(kind==='gmail'?header(p,'content-id'):p.id,300);
  const name=clean(kind==='gmail'?p.filename:(p.dispositionParameters?.filename||p.parameters?.name),300);
  const inline=!/^attachment\b/.test(disp)&&(/^inline\b/.test(disp)||(!!cid&&(related||type.startsWith('image/'))));
  const children=kind==='gmail'?p.parts:p.childNodes;
  if(!type||type.startsWith('multipart/')&&(!Array.isArray(children)||!children.length))complete=false;
  if(/^attachment\b/.test(disp)||name||inline&&cid)out.push({name:name||'attachment',size:Math.max(0,Number(kind==='gmail'?p.body?.size:p.size)||0),type,inline,disposition:inline?'inline':'attachment'});
  if(Array.isArray(children))for(const c of children)walk(c,related||type==='multipart/related',depth+1);
 }
 if(root)walk(root);
 const attachments=out.filter(a=>!a.inline);
 return {attachments,inlineAttachments:out.filter(a=>a.inline),...(complete?{hasAttachments:attachments.length>0,attachmentMetadataVersion:1}:attachments.length?{hasAttachments:true}:{})};
}
export function parsedAttachment(a,index){
 const disposition=String(a.contentDisposition||'').toLowerCase();
 const type=String(a.contentType||'').toLowerCase();
 const inline=disposition!=='attachment'&&(disposition==='inline'||a.related===true||(!!a.cid&&type.startsWith('image/')));
 return {index,name:clean(a.filename||'attachment',300),size:Math.max(0,Number(a.size)||0),type,inline,disposition:inline?'inline':'attachment'};
}
export function gmailMetadataQuery(){
 // Partial-response field mask recursively excludes payload.body.data at every level.
 let node='mimeType,filename,headers(name,value),body(size,attachmentId)';
 for(let i=0;i<14;i++)node='mimeType,filename,headers(name,value),body(size,attachmentId),parts('+node+')';
 return '?'+new URLSearchParams({format:'full',fields:'id,threadId,labelIds,internalDate,snippet,payload('+node+')'});
}
