-- The AI explanation under the weekly check-in, one row per user (ADR-0058 §1): a new week overwrites it.
CREATE TABLE checkin_explanations (
  user_id INTEGER PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  week TEXT NOT NULL, -- Monday of the week the text is about
  status TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
  text TEXT CHECK (text IS NULL OR json_valid(text)), -- CheckinText JSON
  fingerprint TEXT NOT NULL, -- checkinFingerprint at request time (ADR-0058 §4)
  locale TEXT NOT NULL,
  use_profile INTEGER NOT NULL,
  provider TEXT, -- who answered, the fallback included
  model TEXT,
  calls INTEGER NOT NULL DEFAULT 0, -- provider calls this week (ADR-0058 §5)
  error TEXT, -- error code for 'failed'
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  rev INTEGER NOT NULL -- sync counter (ADR-0011 §3)
);
-- The check-in explanation switch (ADR-0058 §7); NULL = on.
ALTER TABLE users ADD COLUMN checkin_explain_enabled INTEGER;
