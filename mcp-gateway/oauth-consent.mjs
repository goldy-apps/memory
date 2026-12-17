// Candidate consent flow. Server-only, no password handling, no live route registration.
import {createHash,randomBytes,timingSafeEqual} from 'node:crypto';
const hash=x=>createHash('sha256').update(x).digest('base64url');
const secret=()=>randomBytes(32).toString('base64url');
const valid=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{43}$/.test(x);
const equal=(a,b)=>valid(a)&&valid(b)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
const deny=()=>{throw Error('access_denied')};
function fingerprint(r){
 if(!r||typeof r!=='object')deny();
 const fields=['clientId','redirectUri','resource','scope','challenge','state'];
 if(fields.some(k=>typeof r[k]!=='string'||!r[k]))deny();
 return hash(JSON.stringify(fields.map(k=>r[k])));
}
export function createConsentStore(db){
 if(!db||typeof db.collection!=='function'||typeof db.runTransaction!=='function')throw Error('Durable Firestore required');
 const ref=k=>{if(!valid(k))deny();return db.collection('goldyMcpOAuthV1Consent').doc(k)};
 return {
  async insert(k,value){await db.runTransaction(async tx=>{tx.create(ref(k),value)})},
  async consume(k,verify){
   return db.runTransaction(async tx=>{
    const doc=ref(k),s=await tx.get(doc);if(!s.exists)deny();
    const r=s.data();if(r.used)deny();
    const result=verify(r);tx.update(doc,{used:true});return result;
   });
  }
 };
}
export function createConsentFlow({store,origin,verifyIdentity,allowedUid,clock=Date.now}){
 const u=new URL(origin);
 if(u.protocol!=='https:'||u.origin!==origin||!allowedUid||typeof verifyIdentity!=='function'||
    typeof store?.insert!=='function'||typeof store?.consume!=='function')throw Error('Consent configuration incomplete');
 return {
  async begin(request){
   const id=secret(),browserSecret=secret(),csrf=secret();
   await store.insert(hash(id),{requestHash:fingerprint(request),browserHash:hash(browserSecret),csrfHash:hash(csrf),expiresAt:clock()+300000,used:false});
   return {id,csrf,cookie:'__Host-goldy-consent='+browserSecret+'; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Lax'};
  },
  async verify(request,context){
   if(!context||context.origin!==origin||context.approved!==true||
      !valid(context.id)||!valid(context.csrf)||!valid(context.browserSecret)||
      typeof context.idToken!=='string'||context.idToken.length>10000||!context.idToken)deny();
   // Must verify signature, expiry, revocation, project, email verification on server.
   const identity=await verifyIdentity(context.idToken);
   if(!identity||identity.uid!==allowedUid||identity.emailVerified!==true||identity.disabled===true)deny();
   const expected=fingerprint(request);
   return store.consume(hash(context.id),r=>{
    if(r.used||!Number.isSafeInteger(r.expiresAt)||r.expiresAt<=clock()||
       !equal(r.requestHash,expected)||!equal(r.browserHash,hash(context.browserSecret))||
       !equal(r.csrfHash,hash(context.csrf)))deny();
    return {approved:true,uid:identity.uid};
   });
  }
 };
}
