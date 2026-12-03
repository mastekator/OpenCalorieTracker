-- Period reports: a snapshot of the numbers and the model's text, and the daily limit (ADR-0030 §2).
CREATE TABLE reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- never reused: a stale client must not reach a newer report
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  use_profile INTEGER NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'ready', 'failed')),
  error TEXT, -- error code for 'failed'
  data TEXT NOT NULL, -- ReportData JSON, { v: 1, ... }
  text TEXT, -- ReviewText JSON
  provider TEXT,
  model TEXT,
  locale TEXT NOT NULL,
  input_hash TEXT NOT NULL, -- sha256 of the buildReport input
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX reports_user ON reports (user_id, created_at);

CREATE TABLE report_usage (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date TEXT NOT NULL, -- serverToday()
  count INTEGER NOT NULL,
  PRIMARY KEY (user_id, date)
);
