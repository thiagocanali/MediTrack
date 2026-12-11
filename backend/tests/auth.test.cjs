'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createFirebaseAuthenticator } = require('../src/auth.cjs');
const accountId = '11111111-1111-4111-8111-111111111111';
const request = { headers: { authorization: 'Bearer aaa.bbb.ccc' }, body: { accountId: 'attacker' } };
test('verified UID maps to account and revocation is checked', async () => {
  const authenticate = createFirebaseAuthenticator({
    firebaseAuth: { verifyIdToken: async (token, revoked) => { assert.equal(token, 'aaa.bbb.ccc'); assert.equal(revoked, true); return { uid: 'firebase-user' }; } },
    resolveAccount: async uid => { assert.equal(uid, 'firebase-user'); return accountId; },
  });
  assert.deepEqual(await authenticate(request), { accountId });
});
test('missing or malformed token never reaches verifier', async () => {
  const authenticate = createFirebaseAuthenticator({ firebaseAuth: { verifyIdToken: async () => assert.fail('unexpected verification') }, resolveAccount: async () => assert.fail('unexpected lookup') });
  for (const authorization of [undefined, 'Basic abc', 'Bearer invalid']) assert.equal(await authenticate({ headers: { authorization } }), null);
});
test('revoked, expired and disabled identities cannot resolve accounts', async () => {
  for (const code of ['auth/id-token-revoked','auth/id-token-expired','auth/user-disabled']) {
    const authenticate = createFirebaseAuthenticator({ firebaseAuth: { verifyIdToken: async () => { throw Object.assign(new Error('private'), { code }); } }, resolveAccount: async () => assert.fail('unexpected lookup') });
    assert.equal(await authenticate(request), null);
  }
});
test('unmapped accounts are rejected and infrastructure errors propagate', async () => {
  const firebaseAuth = { verifyIdToken: async () => ({ uid: 'firebase-user' }) };
  for (const value of [null, 'invalid']) assert.equal(await createFirebaseAuthenticator({ firebaseAuth, resolveAccount: async () => value })(request), null);
  await assert.rejects(createFirebaseAuthenticator({ firebaseAuth, resolveAccount: async () => { throw new Error('unavailable'); } })(request), /unavailable/);
});

test('provider and identity outages fail closed without exposing details', async () => {
  const providerError = Object.assign(new Error('secret upstream details'), { code: 'auth/internal-error' });
  const failedProvider = createFirebaseAuthenticator({
    firebaseAuth: { verifyIdToken: async () => { throw providerError; } },
    resolveAccount: async () => assert.fail('unexpected identity lookup'),
  });
  await assert.rejects(failedProvider(request), error => error?.name === 'Error' && error.message === 'Authentication unavailable');
  const failedIdentity = createFirebaseAuthenticator({
    firebaseAuth: { verifyIdToken: async () => ({ uid: 'firebase-user' }) },
    resolveAccount: async () => { throw new Error('secret database details'); },
  });
  await assert.rejects(failedIdentity(request), error => error?.message === 'Authentication unavailable');
});
