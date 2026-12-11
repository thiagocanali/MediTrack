'use strict';
// Use a dedicated read-only identity lookup pool, never the medication role.
function createAccountResolver(pool) {
  if (typeof pool?.query !== 'function') throw new TypeError('Identity pool required');
  return async uid => {
    if (typeof uid !== 'string' || !uid || uid.length > 128) return null;
    const result = await pool.query('SELECT account_id FROM firebase_identities WHERE firebase_uid = $1', [uid]);
    return result.rows[0]?.account_id ?? null;
  };
}
module.exports = { createAccountResolver };
