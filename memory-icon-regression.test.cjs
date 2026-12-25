const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const read=n=>fs.readFileSync(path.join(__dirname,n)),str=n=>read(n).toString(),rev='20261225-1355';
const sha=n=>crypto.createHash('sha256').update(read(n)).digest('hex');
test('all three previous calendar pictures removed; legacy URLs return byte-identical approved book art',()=>{
 for(const s of [180,192,512]){
   const approved='icons/memory-brand-20261220-1006-'+s+'.png';
   assert.equal(sha('icons/memory-'+s+'.png'),sha(approved));
   assert.equal(sha('icons/memory-ai-'+rev+'-'+s+'.png'),sha(approved));
   const b=read(approved);assert.equal(b.readUInt32BE(16),s);assert.equal(b.readUInt32BE(20),s);
 }
 assert.equal(sha('apple-touch-icon.png'),sha('icons/memory-brand-20261220-1006-180.png'));
});
test('all bookmark, touch icon, share metadata and install icon paths use fresh filenames',()=>{
 const h=str('index.html'),sw=str('launch-sw.js');assert.match(h,new RegExp('rel="icon"[^>]+memory-ai-'+rev+'-192.png'));
 assert.match(h,new RegExp('rel="apple-touch-icon"[^>]+memory-ai-'+rev+'-180.png'));
 assert.match(h,new RegExp('property="og:image"[^>]+memory-ai-'+rev+'-512.png'));
 assert(h.includes('data-logo="icons/memory-ai-'+rev+'-180.png"'));
 for(const n of ['manifest.webmanifest','manifest-zh.webmanifest']){
  const m=JSON.parse(str(n));assert.equal(m.id,'./');assert.equal(m.start_url,'./');assert.equal(m.scope,'./');assert.equal(m.display,'standalone');
  assert.deepEqual(m.icons.map(i=>i.src),[192,512].map(s=>'icons/memory-ai-'+rev+'-'+s+'.png'));
  assert(sw.includes(n+'?v='+rev));assert(h.includes(n+'?v='+rev));assert(sw.includes(n+'?v=20261225-1328'));
 }
 for(const s of [180,192,512])assert(sw.includes('icons/memory-ai-'+rev+'-'+s+'.png'));
 assert(!h.includes('memory-brand-20261220-1006-180.png'));assert(!h.includes('memory-brand-20261220-1006-192.png'));
 assert(sw.includes('goldy-memory-shell-20261225-1551'));
});
