-- The fallback AI model saved by the admin (ADR-0052 §1); one row at most. AI_FALLBACK_* in env override it whole.

CREATE TABLE ai_fallback (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  base_url TEXT,
  api_key_enc TEXT, -- Secrets.seal(…, 'ai_fallback.api_key'); NULL for openai-compatible without a key
  api_key_last4 TEXT,
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  updated_by INTEGER REFERENCES users (id) ON DELETE SET NULL
);
