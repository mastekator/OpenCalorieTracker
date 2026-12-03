-- Vitamins and supplements: the list, "taken" marks and the module flag (ADR-0025 §1).
ALTER TABLE users ADD COLUMN supplements_enabled INTEGER NOT NULL DEFAULT 0;

CREATE TABLE supplements (
  id INTEGER PRIMARY KEY AUTOINCREMENT, -- never reused: a tombstone names an id for good
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  dose_amount REAL, -- NULL = no dose
  dose_unit TEXT, -- one of SUPPLEMENT_UNITS; NULL together with dose_amount
  times_per_day INTEGER CHECK (times_per_day BETWEEN 1 AND 4), -- NULL = as needed
  note TEXT,
  position INTEGER NOT NULL,
  active_from TEXT NOT NULL, -- device 'YYYY-MM-DD': created or taken again
  stopped_on TEXT, -- day it was stopped; NULL = taken now
  rev INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX supplements_user_rev ON supplements (user_id, rev);

CREATE TABLE supplement_doses (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  supplement_id INTEGER NOT NULL REFERENCES supplements (id) ON DELETE CASCADE,
  client_id TEXT NOT NULL, -- idempotency of the offline queue
  date TEXT NOT NULL, -- device day, as a meal's localDate
  taken_at INTEGER NOT NULL,
  dose_amount REAL, -- snapshot of the dose when taken
  dose_unit TEXT,
  deleted INTEGER NOT NULL DEFAULT 0, -- 1 = deleted, the row stays for sync
  rev INTEGER NOT NULL,
  UNIQUE (user_id, client_id)
);
CREATE INDEX supplement_doses_user_rev ON supplement_doses (user_id, rev);
CREATE INDEX supplement_doses_supplement ON supplement_doses (supplement_id);

CREATE TABLE supplement_tombstones (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  supplement_id INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  PRIMARY KEY (user_id, supplement_id)
);
