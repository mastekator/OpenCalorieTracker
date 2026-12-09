-- One-time codes of the native app's sign-in (ADR-0048 §3): issued after a sign-in on
-- /native-login, exchanged with the PKCE verifier for a session within 60 s. Only the hash is kept.

CREATE TABLE native_codes (
  code_hash BLOB PRIMARY KEY, -- sha256 of the code
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  challenge TEXT NOT NULL, -- PKCE S256: base64url(sha256(verifier))
  expires_at INTEGER NOT NULL,
  -- The passkey that signed in, for the session's «this device» mark.
  passkey_id INTEGER REFERENCES passkeys (id) ON DELETE SET NULL
);
