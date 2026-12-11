-- Prototype only. Provision mappings through a trusted administrative process.
BEGIN;
CREATE TABLE firebase_identities (
  firebase_uid text PRIMARY KEY CHECK (char_length(firebase_uid) BETWEEN 1 AND 128),
  account_id uuid NOT NULL UNIQUE REFERENCES app_users(id) ON DELETE RESTRICT
);
REVOKE ALL ON firebase_identities FROM PUBLIC;
COMMIT;
