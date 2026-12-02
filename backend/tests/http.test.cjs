'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { createMedicationHandler } = require('../src/http.cjs');

function poolStub() {
  const calls = [];
  return {
    calls,
    async connect() {
      return { async query(sql, params) {
        calls.push({ sql, params });
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK' || sql.startsWith('SELECT set_config')) return { rows: [] };
        return { rows: sql.startsWith('SELECT id') ? [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', name: 'Meds' }] : [{ id: params[0], name: params[2] }] };
      }, release() {} };
    },
  };
}
async function withServer(handler, run) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await run('http://127.0.0.1:' + server.address().port); }
  finally { await new Promise((resolve, reject) => server.close(e => e ? reject(e) : resolve())); }
}
test('rejects unauthenticated requests before database access', async () => {
  const pool = poolStub();
  await withServer(createMedicationHandler({ pool, authenticate: async () => null }), async base => {
    const response = await fetch(base + '/api/v1/medications');
    assert.equal(response.status, 401);
  });
  assert.equal(pool.calls.length, 0);
});
test('GET uses account identity returned by authenticator', async () => {
  const pool = poolStub();
  const account = '11111111-1111-4111-8111-111111111111';
  await withServer(createMedicationHandler({ pool, authenticate: async () => ({ accountId: account }) }), async base => {
    const response = await fetch(base + '/api/v1/medications');
    assert.equal(response.status, 200);
    assert.equal((await response.json()).items.length, 1);
  });
  assert.deepEqual(pool.calls[1].params, [account]);
});
test('POST rejects invalid names and never accepts account ID from body', async () => {
  const pool = poolStub();
  const account = '11111111-1111-4111-8111-111111111111';
  await withServer(createMedicationHandler({ pool, authenticate: async () => ({ accountId: account }) }), async base => {
    const bad = await fetch(base + '/api/v1/medications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: ' ', accountId: '22222222-2222-4222-8222-222222222222' }) });
    assert.equal(bad.status, 422);
    const good = await fetch(base + '/api/v1/medications', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: ' My medication ', accountId: '22222222-2222-4222-8222-222222222222' }) });
    assert.equal(good.status, 201);
  });
  const insert = pool.calls.find(c => c.sql.startsWith('INSERT'));
  assert.equal(insert.params[1], account);
});

test('unknown routes do not authenticate or access the database', async () => {
  const pool = poolStub();
  let calls = 0;
  await withServer(createMedicationHandler({ pool, authenticate: async () => { calls++; return null; } }), async base => {
    for (const path of ['/api/v1/medications-extra', '/api/v1/medications/not-a-uuid']) {
      assert.equal((await fetch(base + path)).status, 404);
    }
  });
  assert.equal(calls, 0);
  assert.equal(pool.calls.length, 0);
});
test('rejects malformed and non-object JSON without database access', async () => {
  const pool = poolStub();
  const accountId = '11111111-1111-4111-8111-111111111111';
  await withServer(createMedicationHandler({ pool, authenticate: async () => ({ accountId }) }), async base => {
    for (const body of ['null', '[]', '123', '{']) {
      const response = await fetch(base + '/api/v1/medications', { method: 'POST', body });
      assert.equal(response.status, 400);
    }
  });
  assert.equal(pool.calls.length, 0);
});

test('authentication provider outage returns safe 503 and never queries medications', async () => {
  const { AuthenticationUnavailable } = require('../src/auth.cjs');
  const pool = poolStub();
  await withServer(createMedicationHandler({ pool, authenticate: async () => { throw new AuthenticationUnavailable(); } }), async base => {
    const response = await fetch(base + '/api/v1/medications');
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { error: { code: 'AUTH_UNAVAILABLE' } });
    assert.equal(response.headers.get('cache-control'), 'no-store');
  });
  assert.equal(pool.calls.length, 0);
});

test('rejects oversized UTF-8 HTTP payloads before invoking persistence', async () => {
  const pool = poolStub();
  const accountId = '11111111-1111-4111-8111-111111111111';
  await withServer(createMedicationHandler({ pool, authenticate: async () => ({ accountId }) }), async base => {
    const payload = JSON.stringify({ name: 'é'.repeat(5000) });
    assert.ok(Buffer.byteLength(payload) > 8192);
    const response = await fetch(base + '/api/v1/medications', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: payload,
    });
    assert.equal(response.status, 413);
    assert.deepEqual(await response.json(), { error: { code: 'BODY_TOO_LARGE' } });
  });
  assert.equal(pool.calls.length, 0);
});
