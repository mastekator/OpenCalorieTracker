-- imports.source gets 'weighings', the CSV of a scale app (ADR-0065 §4).
-- SQLite cannot change a CHECK in place, so the table is rebuilt (see 0018_meal_barcode); the
-- migration runner turns foreign keys off and checks them before the commit.
CREATE TABLE imports_new (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  source TEXT NOT NULL CHECK (source IN ('oct', 'csv', 'mfp', 'cronometer', 'weighings')),
  file_sha256 TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft', 'done')),
  mapping TEXT, -- JSON column mapping and date order ("Other CSV", weighings)
  records INTEGER, -- dishes or weighings written, for the history
  created_at INTEGER NOT NULL,
  committed_at INTEGER
);
INSERT INTO imports_new (id, user_id, source, file_sha256, status, mapping, records, created_at,
  committed_at)
SELECT id, user_id, source, file_sha256, status, mapping, records, created_at, committed_at
FROM imports;
DROP TABLE imports;
ALTER TABLE imports_new RENAME TO imports;
CREATE INDEX imports_user ON imports (user_id, status);
