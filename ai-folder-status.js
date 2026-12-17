/* AI folder update state; consumes a successful, folder-scoped Drive listing.
   Does not create files, invent notifications, authorize AI, or query the entire Drive. */
export const AI_FOLDER_NAME='AI文件';
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=512;
function records(snapshot){
 if(snapshot?.complete!==true||!validId(snapshot.folderId)||!Array.isArray(snapshot.files))throw Error('A complete authenticated AI-folder listing is required');
 const rows=new Map();
 for(const f of snapshot.files){
  if(f?.trashed||f?.mimeType==='application/vnd.google-apps.folder')continue;
  if(!validId(f?.id)||!Array.isArray(f.parents)||!f.parents.includes(snapshot.folderId))throw Error('File outside the authorized folder');
  const version=String(f.version??f.modifiedTime??'');
  if(!version)throw Error('File revision is unavailable');
  rows.set(f.id,version);
 }
 return rows;
}
export function aiFolderUpdates(snapshot,seen={}){
 const current=records(snapshot);
 return [...current].filter(([id,version])=>!Object.prototype.hasOwnProperty.call(seen,id)||seen[id]!==version).map(([id])=>id);
}
export function markAiFolderViewed(snapshot){return Object.fromEntries(records(snapshot))}
export function aiFolderSeenKey(uid,driveAccountId,folderId){
 if(![uid,driveAccountId,folderId].every(validId))throw Error('Account and folder identity are required');
 return 'goldy.memory.ai-seen.v1:'+JSON.stringify([uid,driveAccountId,folderId]);
}
