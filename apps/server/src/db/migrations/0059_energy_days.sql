-- Active energy burned per user and date, sent by the mobile app (ADR-0048 §7). active_kcal NULL
-- is a deleted day kept so the deletion syncs by rev, as with weighings.

CREATE TABLE energy_days (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  date TEXT NOT NULL, -- 'YYYY-MM-DD'
  active_kcal INTEGER, -- NULL = deleted
  rev INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, date)
);
CREATE INDEX energy_days_user_rev ON energy_days (user_id, rev);
