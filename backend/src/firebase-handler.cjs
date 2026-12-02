'use strict';
const { createMedicationHandler } = require('./http.cjs');
const { createFirebaseAuthenticator } = require('./auth.cjs');
const { createAccountResolver } = require('./identity.cjs');
function createFirebaseMedicationHandler({ pool, identityPool, firebaseAuth }) {
  if (pool === identityPool) throw new TypeError('Separate identity and medication pools required');
  return createMedicationHandler({ pool, authenticate: createFirebaseAuthenticator({ firebaseAuth, resolveAccount: createAccountResolver(identityPool) }) });
}
module.exports = { createFirebaseMedicationHandler };
