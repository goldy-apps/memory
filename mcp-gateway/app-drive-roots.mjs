// Goldy Apps directory policy. Run only after server-side user and Drive identity verification.
// The registry follows the seven-app proposed layout. Do not widen OAuth scopes.
export const APP_ROOTS=Object.freeze({drive:'Drive',memory:'Memory',english:'English',ledger:'Ledger',period:'Period',marketing:'Marketing',destiny:'Destiny'});
const LEGACY_ROOTS=Object.freeze({drive:'魔法云盘',memory:'魔法记忆',english:'魔法英语',ledger:'魔法记账本',period:'魔法生理期',marketing:'魔法营销',destiny:'魔法命理'});
const FOLDER='application/vnd.google-apps.folder';
const validId=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,250}$/.test(v);
const fields='id,name,mimeType,parents,trashed,appProperties';
export async function resolveAppRoot({api,list,account,app,allowCreate=false}){
 if(!Object.hasOwn(APP_ROOTS,app)||!account?.uid||!/^[a-f0-9]{64}$/.test(account.ownerKey))throw Error('Invalid verified app/account');
 const googleRoot=await api('files/root?fields=id');
 if(!validId(googleRoot.id))throw Error('Invalid Google Drive root');
 const parent=googleRoot.id,name=APP_ROOTS[app];
 const props=app==='memory'?{goldyMemoryOwner:account.ownerKey,goldyMemoryRole:'root'}:{goldyAppsOwner:account.ownerKey,goldyAppsApp:app,goldyAppsRole:'root'};
 const filter="'"+parent+"' in parents and mimeType = '"+FOLDER+"' and "+Object.entries(props).map(([k,v])=>"appProperties has { key='"+k+"' and value='"+v+"' }").join(' and ');
 const lookup=()=>list(filter,2);
 let roots=await lookup();
 if(roots.length>1)throw Error('Duplicate app roots; refusing to select');
 if(!roots.length){
  // Memory must reuse its original root. Never create a replacement for inaccessible history.
  if(!allowCreate||app==='memory')throw Error('Existing authorized app root is not uniquely accessible');
  const sameName=await list("'"+parent+"' in parents and mimeType = '"+FOLDER+"' and name = '"+name+"'",2);
  const legacyName=await list("'"+parent+"' in parents and mimeType = '"+FOLDER+"' and name = 'Goldy Apps - "+LEGACY_ROOTS[app]+"'",2);
  if(sameName.length||legacyName.length)throw Error('Existing unverified directory; refusing to duplicate or adopt');
  const created=await api('files?fields='+encodeURIComponent(fields),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,mimeType:FOLDER,parents:[parent],appProperties:props,properties:{goldySystemRoot:'1',goldySystemApp:app},folderColorRgb:'#cc3a21',description:'系统数据，请勿删除 / System data — do not delete'})});
  if(!validId(created.id))throw Error('Directory creation not confirmed');
  roots=await lookup();
  if(roots.length!==1||roots[0].id!==created.id)throw Error('Directory identity not uniquely confirmed');
 }
 const root=roots[0].id;
 if(!validId(root))throw Error('Invalid app directory ID');
 async function verifyRoot(){
  const f=await api('files/'+root+'?fields='+encodeURIComponent(fields));
  if(f.id!==root||f.trashed!==false||f.mimeType!==FOLDER||f.parents?.length!==1||f.parents[0]!==parent||Object.entries(props).some(([k,v])=>f.appProperties?.[k]!==v))throw Error('App root identity changed');
  return f;
 }
 await verifyRoot();
 return {root,verifyRoot};
}
