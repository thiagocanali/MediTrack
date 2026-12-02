'use strict';
const { randomUUID } = require('node:crypto');
const { listMedications, createMedication, renameMedication } = require('./medications.cjs');
const { AuthenticationUnavailable } = require('./auth.cjs');

function send(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body === undefined ? '' : JSON.stringify(body));
}
async function readJson(req, limit = 8192) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of req) {
    const data = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    bytes += data.byteLength;
    if (bytes > limit) {
      const error = new Error('Request body too large'); error.status = 413; throw error;
    }
    chunks.push(data);
  }
  if (!bytes) return {};
  const raw = Buffer.concat(chunks, bytes).toString('utf8');
  try { const body = JSON.parse(raw); if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Expected object'); return body; }
  catch { const error = new Error('Invalid JSON'); error.status = 400; throw error; }
}

// authenticate(req) must validate a real server-side session and return
// { accountId }. It must never trust account IDs from request input.
function createMedicationHandler({ pool, authenticate }) {
  if (!pool || typeof authenticate !== 'function') throw new TypeError('pool and authenticate are required');
  return async function handler(req, res) {
    try {
      const url = new URL(req.url, 'http://localhost');
      const match = url.pathname.match(/^\/api\/v1\/medications\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})$/i);
      if (url.pathname !== '/api/v1/medications' && !match) return send(res, 404, { error: { code: 'NOT_FOUND' } });
      const session = await authenticate(req);
      if (!session || typeof session.accountId !== 'string') return send(res, 401, { error: { code: 'UNAUTHENTICATED' } });
      if (url.pathname === '/api/v1/medications' && req.method === 'GET') {
        return send(res, 200, { items: await listMedications(pool, session.accountId) });
      }
      if (url.pathname === '/api/v1/medications' && req.method === 'POST') {
        const body = await readJson(req);
        const item = await createMedication(pool, session.accountId, randomUUID(), body.name);
        return send(res, 201, item);
      }
      if (match && req.method === 'PATCH') {
        const body = await readJson(req);
        const item = await renameMedication(pool, session.accountId, match[1], body.name);
        return item ? send(res, 200, item) : send(res, 404, { error: { code: 'NOT_FOUND' } });
      }
      return send(res, 405, { error: { code: 'METHOD_NOT_ALLOWED' } });
    } catch (error) {
      if (error instanceof AuthenticationUnavailable) return send(res, 503, { error: { code: 'AUTH_UNAVAILABLE' } });
      if (error.status) return send(res, error.status, { error: { code: error.status === 413 ? 'BODY_TOO_LARGE' : 'INVALID_REQUEST' } });
      if (error instanceof TypeError || error instanceof RangeError) return send(res, 422, { error: { code: 'VALIDATION_ERROR', message: 'Invalid medication request' } });
      if (error.code === '23505') return send(res, 409, { error: { code: 'CONFLICT' } });
      // Do not leak database or authentication internals.
      return send(res, 500, { error: { code: 'INTERNAL_ERROR' } });
    }
  };
}
module.exports = { createMedicationHandler };
