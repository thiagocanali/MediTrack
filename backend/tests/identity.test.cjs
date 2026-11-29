'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAccountResolver } = require('../src/identity.cjs');
const { createFirebaseMedicationHandler } = require('../src/firebase-handler.cjs');
test('identity lookup is parameterized and returns only mapped UUID', async () => {
  const uid = "user' OR 1=1";
  const resolve = createAccountResolver({ query: async (sql, params) => {
    assert.match(sql, /firebase_uid = \$1/);
    assert.deepEqual(params, [uid]);
    return { rows: [{ account_id: '11111111-1111-4111-8111-111111111111' }] };
  } });
  assert.equal(await resolve(uid), '11111111-1111-4111-8111-111111111111');
});
test('composition rejects shared identity and medication pool', () => {
  const pool = {};
  assert.throws(() => createFirebaseMedicationHandler({ pool, identityPool: pool }), /Separate/);
});
