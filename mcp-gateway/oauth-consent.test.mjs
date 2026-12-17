import test from 'node:test';
import assert from 'node:assert/strict';
import {createConsentFlow,createConsentStore} from './oauth-consent.mjs';
const origin='https://example.test',request={clientId:'chat',redirectUri:'https://client.test/cb',resource:origin+'/mcp',scope:'memory',challenge:'x',state:'s'};
function fixture(){
 let now=1000,rows=new Map(),tail=Promise.resolve();
 const db={collection:n=>({doc:k=>n+'/'+k}),runTransaction(fn){
  const p=tail.then(async()=>{const next=new Map(rows),tx={get:async k=>({exists:next.has(k),data:()=>next.get(k)}),create(k,v){if(next.has(k))throw Error('exists');next.set(k,v)},update(k,v){next.set(k,{...next.get(k),...v})}};
   const r=await fn(tx);rows=next;return r;});tail=p.catch(()=>{});return p;}};
 const flow=createConsentFlow({store:createConsentStore(db),origin,allowedUid:'uid-a',clock:()=>now,verifyIdentity:async t=>t==='valid'?{uid:'uid-a',emailVerified:true}:t==='other'?{uid:'uid-b',emailVerified:true}:null});
 return {flow,advance:()=>{now+=300001},rows:()=>rows};
}
async function begin(flow){const b=await flow.begin(request);return {...b,origin,approved:true,idToken:'valid',browserSecret:b.cookie.split(';')[0].split('=')[1]};}
test('explicit consent, browser binding, identity and request binding required',async()=>{
 const {flow}=fixture(),ctx=await begin(flow);
 for(const patch of [{approved:false},{origin:'https://evil.test'},{idToken:'other'},{idToken:'bad'},{csrf:'a'.repeat(43)},{browserSecret:'b'.repeat(43)}])await assert.rejects(flow.verify(request,{...ctx,...patch}),/access_denied/);
 await assert.rejects(flow.verify({...request,state:'changed'},ctx),/access_denied/);
 assert.equal((await flow.verify(request,ctx)).uid,'uid-a');
});
test('one consent cannot be reused or consumed concurrently',async()=>{
 const {flow}=fixture(),ctx=await begin(flow),r=await Promise.allSettled([flow.verify(request,ctx),flow.verify(request,ctx)]);
 assert.equal(r.filter(x=>x.status==='fulfilled').length,1);await assert.rejects(flow.verify(request,ctx),/access_denied/);
});
test('expired consent rejected, secrets stored only as hashes',async()=>{
 const f=fixture(),ctx=await begin(f.flow),saved=JSON.stringify([...f.rows().values()]);
 for(const s of [ctx.id,ctx.csrf,ctx.browserSecret,ctx.idToken])assert.ok(!saved.includes(s));
 assert.match(ctx.cookie,/HttpOnly; Secure; SameSite=Lax/);
 f.advance();await assert.rejects(f.flow.verify(request,ctx),/access_denied/);
});
