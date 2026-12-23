import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const source=readFileSync(new URL('./server.mjs',import.meta.url),'utf8');
const begin=source.indexOf('function memoryPilotAllowed('),end=source.indexOf('async function driveConnection(',begin);
const E={GOLDY_FIREBASE_PROJECT:'qa-project',GOLDY_ALLOWED_UID:'qa-legacy'};
const claim=(uid,extras={})=>({aud:'qa-project',iss:'https://securetoken.google.com/qa-project',sub:uid,exp:Date.now()/1000+500,auth_time:12345,...extras});
const req=c=>({headers:{authorization:'Bearer header.'+Buffer.from(JSON.stringify(c)).toString('base64url')+'.signature'}});
let lookupUser,lookups=0;
const scope={E,Buffer,Date,problem:msg=>Error(msg),hash:x=>x,call:async()=>{lookups++;return {json:async()=>({users:[lookupUser]})}}};
vm.createContext(scope);vm.runInContext(source.slice(begin,end)+';globalThis.auth=goldyAuth;',scope);
async function auth(uid,mem=true,extra={}){lookupUser={localId:uid,emailVerified:true,...extra};return scope.auth(req(claim(uid)),mem)}
test('blank pilot denies all memory routes without touching Google',async()=>{delete E.GOLDY_MEMORY_PILOT_UIDS;let start=lookups;await assert.rejects(auth('qa-A'));await assert.rejects(auth('qa-B'));assert.equal(lookups,start)});
test('only exact UID in pilot allowed and old authorization unchanged',async()=>{E.GOLDY_MEMORY_PILOT_UIDS='qa-A';assert.equal((await auth('qa-A')).uid,'qa-A');await assert.rejects(auth('qa-B'));await assert.rejects(auth('qa'));assert.equal((await auth('qa-legacy',false)).uid,'qa-legacy');await assert.rejects(auth('qa-A',false))});
test('two pilot users isolated; disabled, unverified or revoked credentials rejected',async()=>{E.GOLDY_MEMORY_PILOT_UIDS=' qa-A,qa-B ';assert.notEqual((await auth('qa-A')).ownerKey,(await auth('qa-B')).ownerKey);await assert.rejects(auth('qa-B',true,{disabled:true}));await assert.rejects(auth('qa-B',true,{emailVerified:false}));await assert.rejects(auth('qa-B',true,{validSince:'12346'}));await assert.rejects(scope.auth(req(claim('qa-A',{aud:'other'})),true))});
