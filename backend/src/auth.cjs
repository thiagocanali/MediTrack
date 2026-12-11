'use strict';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
class AuthenticationUnavailable extends Error { constructor() { super('Authentication unavailable'); } }
const rejected = new Set(['auth/id-token-expired','auth/id-token-revoked','auth/invalid-id-token','auth/argument-error','auth/user-disabled','auth/user-not-found']);

// firebaseAuth must be a server-side Firebase Admin Auth instance.
// resolveAccount maps a verified Firebase UID to a provisioned account UUID.
function createFirebaseAuthenticator({ firebaseAuth, resolveAccount }) {
  if (typeof firebaseAuth?.verifyIdToken !== 'function' || typeof resolveAccount !== 'function') throw new TypeError('Authentication dependencies required');
  return async function authenticate(req) {
    const header = req.headers.authorization;
    const match = typeof header === 'string' && /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(header);
    if (!match || match[1].length > 8192) return null;
    let decoded;
    try { decoded = await firebaseAuth.verifyIdToken(match[1], true); }
    catch (error) { if (rejected.has(error?.code)) return null; throw new AuthenticationUnavailable(); }
    if (typeof decoded?.uid !== 'string' || !decoded.uid || decoded.uid.length > 128) return null;
    let accountId;
    try { accountId = await resolveAccount(decoded.uid); }
    catch { throw new AuthenticationUnavailable(); }
    if (typeof accountId !== 'string' || !UUID.test(accountId)) return null;
    return { accountId };
  };
}
module.exports = { createFirebaseAuthenticator, AuthenticationUnavailable };
