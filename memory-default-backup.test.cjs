const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const src=fs.readFileSync(__dirname+'/index.html','utf8'),css=fs.readFileSync(__dirname+'/memory-comprehensive.css','utf8');
function cut(a,b){const i=src.indexOf(a),j=src.indexOf(b,i+1);assert(i>=0&&j>i);return src.slice(i,j)}
function harness({consent=null,targets=null,status={officialReady:true,personalReady:true,grantReady:true},driveStatusError=null,records=[],drive=[],failOfficial=false,failPersonal=false,confirmResult=true}={}){
 let owner='uid:A',ctx={owner,signal:new AbortController().signal,ready:true},trace=[],storage=new Map(),refreshes=0;
 const key='goldy.memory.replicaConsent.'+encodeURIComponent(owner),targetKey='goldy.memory.backup.targets.'+encodeURIComponent(owner);
 if(consent!==null)storage.set(key,consent);if(targets!==null)storage.set(targetKey,JSON.stringify(targets));
 const sb={AbortController,AbortSignal,Promise,console:{warn:()=>{}},Date,localRevision:0,currentMemoryOwner:()=>owner,storeOwner:owner,session:ctx,localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,v)},L:(z,e)=>z,confirm:s=>{trace.push(['confirm',s]);return confirmResult},navigator:{onLine:true},notes:[],uid:()=>Math.random().toString(36).slice(2),cloudPending:new Map(),pendingMemoryRows:()=>[],recallPage:()=>false,page:'present',refresh:()=>{refreshes++},GoldyMemoryStore:{cursor:async()=>0,firebaseCursor:async()=>0},prepareFirebaseReplica:async()=>{},verifyMemoryAttachments:async()=>true,officialWire:x=>({...x})};
 sb.persistReplica=async(next,c,cur,run)=>{sb.notes=next;sb.localRevision++;trace.push(['persist',next.length])};
 sb.window={GoldyAccount:{state:()=>({uid:owner.slice(4),emailVerified:true})}};
 sb.GoldyMemoryOfficial={request:async input=>{trace.push(['replica',input.action]);if(input.action==='status'){if(status instanceof Error)throw status;return {officialReady:status.officialReady===true}}if(input.action==='pull'){if(failOfficial)throw Error('official down');return {records,cursor:records.length,more:false}}if(input.action==='push')return {confirmed:true,id:input.record.id,revision:10};throw Error('Unexpected official request')}};
 sb.officialRequest=async(input,c,endpoint,run)=>{
  trace.push([endpoint,input.action||'read']);
  if(endpoint==='backup-status'){if(driveStatusError)throw driveStatusError;if(status instanceof Error)throw status;return status}
  if(endpoint==='replica'&&input.action==='pull'){if(failOfficial)throw Error('official down');return {records,cursor:records.length,more:false}}
  if(endpoint==='personal-delta'){if(failPersonal)throw Error('drive down');return {records:drive,present:drive.map(r=>r.id),deleted:[]}}
  if(endpoint==='replica'&&input.action==='push')return {confirmed:true,id:input.record.id,revision:10};
  if(endpoint==='personal-write')return {record:{...input.record,_driveId:'drive-f-'+input.record.id,_driveVersion:'v1'}};
  throw Error('unexpected endpoint '+endpoint)
 };
 vm.createContext(sb);
 vm.runInContext(cut('function assertSession','function abortSession')+cut('async function mergeRemote','let replicaBusy')+cut('let replicaBusy=null;','async function verifiedPersonalWriteReceipt')+cut('async function officialFirebaseRequest','function showBackupControls')+cut('async function pullPersonalReplica','window.addEventListener(\'storage\'')+cut('const backupTargets=','const settingsGroups=')+";this.enabled=replicaEnabled;this.targets=backupTargets;",sb);
 sb.verifiedPersonalWriteReceipt=async()=>true;
 sb.verifiedTrashReceipt=()=>true;
 return {sb,ctx,trace,storage,key,targetKey,refreshes:()=>refreshes,enabled:()=>sb.enabled(),targets:()=>Array.from(sb.targets()),switchOwner:()=>{owner='uid:B';sb.storeOwner=owner;sb.session={owner,ready:true,signal:new AbortController().signal}}}
}
test('new authenticated installation defaults ON all three targets without modifying prior explicit pause',()=>{
 const a=harness();assert.equal(a.enabled(),true);assert.deepEqual(a.targets(),[true,true]);assert.equal(a.storage.has(a.key),false);
 const p=harness({consent:'0'});assert.equal(p.enabled(),false);assert.equal(p.storage.get(p.key),'0');
 const x=harness({consent:'corrupt'});assert.equal(x.enabled(),false);
 const target=harness({targets:[false,true]});assert.deepEqual(target.targets(),[false,true]);assert.equal(target.enabled(),true);
 const none=harness({targets:[false,false]});assert.equal(none.enabled(),false);assert.match(src,/local\.checked=true;locked\.disabled=true|locked\.checked=true;locked\.disabled=true/);
});
test('attempting to pause asks clear consequence; cancel retains setting; confirm pauses without deleting anything',()=>{
 const cancel=harness({confirmResult:false});assert.equal(cancel.sb.pauseAutomaticBackup(),false);assert.equal(cancel.enabled(),true);assert.equal(cancel.storage.has(cancel.key),false);
 assert.match(cancel.trace[0][1],/更换设备、卸载或清除本机数据/);assert.match(cancel.trace[0][1],/不会被删除/);
 const accept=harness();assert.equal(accept.sb.pauseAutomaticBackup(),true);assert.equal(accept.storage.get(accept.key),'0');assert.equal(accept.enabled(),false);
 assert.match(src,/p\[i\]&&!c\.checked&&!confirmBackupPause\(L\(z,e\)\)\)\{c\.checked=p\[i\];return\}/);
});
test('missing status endpoint never uploads and reports unavailable; existing local data stays',async()=>{
 const h=harness({status:Object.assign(Error('missing'),{status:404})});h.sb.notes=[{id:'local',text:'offline note'}];await h.sb.syncReplicas();
 assert.deepEqual(h.trace,[['replica','status'],['backup-status','read']]);assert.equal(h.ctx.backupStatusError,'missing');assert.equal(h.sb.notes[0].text,'offline note');
});
test('new blank installation pulls both confirmed histories before any push and refreshes local display',async()=>{
 const h=harness({records:[{record:{id:'official',text:'official cloud note',updated:1,created:1},rev:1,op:'other'}],drive:[{id:'personal',text:'personal cloud note',created:2,updated:2,_driveId:'f',_driveVersion:'1'}]});
 await h.sb.syncReplicas();
 const calls=h.trace.filter(x=>x[0]!=='persist');
 assert.deepEqual(calls.slice(0,4),[['replica','status'],['backup-status','read'],['replica','pull'],['personal-delta','read']]);
 assert.equal(h.sb.notes.length,2);assert(h.sb.notes.some(x=>x.id==='official'));assert(h.sb.notes.some(x=>x.id==='personal'));assert(h.refreshes()>0);
 assert(calls.findIndex(x=>x[1]==='push')>3);assert(calls.findIndex(x=>x[0]==='personal-write')>3);
});
test('personal service ready without verified prior grant is never called; official history still reads',async()=>{
 const h=harness({status:{officialReady:true,personalReady:true,grantReady:false}});await h.sb.syncReplicas();assert.deepEqual(h.trace.filter(x=>x[0]!=='persist'),[['replica','status'],['backup-status','read'],['replica','pull']]);
});
test('failed official pull cannot push that destination; failed Drive pull cannot write that destination',async()=>{
 const a=harness({failOfficial:true});a.sb.notes=[{id:'local',text:'original'}];await a.sb.syncReplicas();assert(!a.trace.some(x=>x[0]==='replica'&&x[1]==='push'));assert.equal(a.sb.notes[0].text,'original');
 const d=harness({failPersonal:true});d.sb.notes=[{id:'local',text:'original'}];await d.sb.syncReplicas();assert(!d.trace.some(x=>x[0]==='personal-write'));assert.equal(d.sb.notes[0].text,'original');
});
test('explicit target off prevents that destination and display-only backup button grouping is three equal columns',async()=>{
 const h=harness({targets:[false,true]});await h.sb.syncReplicas();assert(!h.trace.some(x=>x[0]==='replica'));assert(h.trace.some(x=>x[0]==='personal-delta'));
 assert.match(src,/pairSettingsButtons\(host,\[\[\['恢复自动备份','Resume backup'\],\['暂停自动备份','Pause backup'\],\['重试待同步记录','Retry pending records'\]\]\]\)/);
 assert.match(css,/\.memory-backup-actions\{grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
});

test('official account pull and push still complete with old Drive gateway 404',async()=>{const h=harness({driveStatusError:Object.assign(Error('unavailable'),{status:404})});h.sb.notes=[{id:'local',text:'new item'}];await h.sb.syncReplicas();assert(h.trace.some(x=>x[0]==='replica'&&x[1]==='pull'));assert(h.trace.some(x=>x[0]==='replica'&&x[1]==='push'));assert(!h.trace.some(x=>x[0]==='personal-write'));assert.equal(h.ctx.backupCapabilities.official,true);assert.equal(h.ctx.backupCapabilities.personal,false);assert.equal(h.sb.notes[0]._firebaseRev,10)});
