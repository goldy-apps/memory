// Candidate OAuth authorization-code / PKCE primitives. No HTTP routes or live store.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
const b64 = b => b.toString('base64url');
const digest = value => b64(createHash('sha256').update(value, 'utf8').digest());
const random = () => b64(randomBytes(32));
const validVerifier = x => typeof x === 'string' && /^[A-Za-z0-9._~-]{43,128}$/.test(x);
const validChallenge = x => typeof x === 'string' && /^[A-Za-z0-9_-]{43}$/.test(x);
const validToken = validChallenge;
const equal = (a,b) => typeof a === 'string' && typeof b === 'string' && Buffer.byteLength(a)===Buffer.byteLength(b) && timingSafeEqual(Buffer.from(a),Buffer.from(b));
const fail = () => { throw new Error('invalid_grant'); };
export function challengeFor(verifier) {
  if (!validVerifier(verifier)) throw new Error('invalid_request');
  return digest(verifier);
}
export function validateAuthorization(input, client, resource) {
  if (!client || !input || typeof client.id !== 'string' || !Array.isArray(client.redirectUris) ||
      input.client_id !== client.id || !client.redirectUris.includes(input.redirect_uri) ||
      input.response_type !== 'code' || input.code_challenge_method !== 'S256' ||
      !validChallenge(input.code_challenge) || input.resource !== resource ||
      input.scope !== 'memory' || typeof input.state !== 'string' || !input.state || input.state.length > 1024)
    throw new Error('invalid_request');
  // Exact pre-registered HTTPS redirect, not user-supplied origin matching.
  const redirect = new URL(input.redirect_uri), target = new URL(resource);
  if (redirect.protocol !== 'https:' || redirect.hash || redirect.username || redirect.password ||
      target.protocol !== 'https:' || target.hash || target.username || target.password)
    throw new Error('invalid_request');
  return {clientId:client.id, redirectUri:input.redirect_uri, resource, scope:'memory', challenge:input.code_challenge, state:input.state};
}
// Call only after verified Goldy Account authentication and explicit consent.
// Store only the code digest. The durable adapter must atomically insert and consume.
export function issueCode(request, verifiedUid, now=Date.now()) {
  if (!request || !validChallenge(request.challenge) || typeof verifiedUid !== 'string' || !verifiedUid || !Number.isSafeInteger(now))
    throw new Error('invalid_request');
  const code = random();
  const {state, ...binding} = request;
  return {code, state, record:{...binding, uid:verifiedUid, digest:digest(code), expiresAt:now+300000}};
}
export function validateCode(record, input, now=Date.now()) {
  if (!record || !input || !validToken(input.code) || !validVerifier(input.code_verifier) ||
      !equal(record.digest,digest(input.code)) || !equal(record.challenge,digest(input.code_verifier)) ||
      record.clientId !== input.client_id || record.redirectUri !== input.redirect_uri ||
      record.resource !== input.resource || record.scope !== 'memory' ||
      !Number.isSafeInteger(record.expiresAt) || record.expiresAt <= now || !record.uid) fail();
  return {uid:record.uid,clientId:record.clientId,resource:record.resource,scope:record.scope};
}
// transactCode must lock/consume the code and persist the grant as ONE durable transaction.
// Returning tokens before the committed transaction succeeds is forbidden.
export async function redeemCode(store, input, now=Date.now()) {
  if (!validToken(input?.code)) fail();
  return store.transactCode(digest(input.code), record => {
    const binding=validateCode(record,input,now);
    return newGrant(binding,now);
  });
}
function newGrant(binding,now) {
  const access=random(), refresh=random();
  return {result:{access_token:access,token_type:'Bearer',expires_in:900,refresh_token:refresh,scope:binding.scope},
    record:{...binding,accessDigest:digest(access),refreshDigest:digest(refresh),accessExpiresAt:now+900000,refreshExpiresAt:now+30*86400000}};
}
// transactRefresh must atomically revoke the prior access/refresh pair, persist the new
// pair, reject used/revoked refresh tokens and retain replay evidence. No local-memory fallback.
export async function rotateRefresh(store,input,now=Date.now()) {
  if (!validToken(input?.refresh_token)) fail();
  const key=digest(input.refresh_token);
  return store.transactRefresh(key, record => {
    if (!record || record.revoked || !equal(record.refreshDigest,key) ||
        record.clientId!==input.client_id || record.resource!==input.resource ||
        record.scope!=='memory' || !record.uid ||
        !Number.isSafeInteger(record.refreshExpiresAt) || record.refreshExpiresAt<=now) fail();
    const {uid,clientId,resource,scope}=record;
    const next=newGrant({uid,clientId,resource,scope},now);
    // Rotation cannot silently extend the original authorization lifetime.
    next.record.refreshExpiresAt=record.refreshExpiresAt;
    return next;
  });
}
export function tokenDigest(token) {
  if (!validToken(token)) fail();
  return digest(token);
}
