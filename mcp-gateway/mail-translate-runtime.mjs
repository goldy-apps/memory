import {inspectMailServiceAccount} from './mail-runtime.mjs';
import {createTranslator,translatorConfig} from './mail-translate.mjs';
import {getApps,initializeApp,cert} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
import {getFirestore} from 'firebase-admin/firestore';
import {createHash} from 'node:crypto';
export async function initializeTranslation(env){
 const config=translatorConfig(env);if(!config)return null;
 const {key}=inspectMailServiceAccount(env);if(!key||env.GOLDY_FIREBASE_PROJECT!=='goldy-apps-account')return null;
 const app=getApps().find(x=>x.name==='goldy-mail-translation')||initializeApp({projectId:'goldy-apps-account',credential:cert(key)},'goldy-mail-translation');
 const auth=getAuth(app),db=getFirestore(app);
 return createTranslator({config,verify:async bearer=>{try{const m=String(bearer||'').match(/^Bearer ([A-Za-z0-9._-]{20,10000})$/);if(!m)return null;const c=await auth.verifyIdToken(m[1],true);const u=await auth.getUser(c.uid);return c.aud==='goldy-apps-account'&&c.email_verified&&u.emailVerified&&!u.disabled?c.uid:null}catch{return null}},
 limit:uid=>db.runTransaction(async tx=>{const doc=db.collection('goldyMcpMailTranslationLimitsV1').doc(createHash('sha256').update(uid).digest('hex'));const row=(await tx.get(doc)).data(),day=Math.floor(Date.now()/86400000),n=row?.day===day?row.count:0;if(n>=50)return false;tx.set(doc,{day,count:n+1});return true})});
}
