-- A part of a meal offered to a linked user (ADR-0073 §3).
CREATE TABLE splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL, -- from the sender: a repeated request finds the first split
  from_user INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_user INTEGER REFERENCES users(id) ON DELETE SET NULL,
  to_name TEXT, -- when sent; cleared with the account
  meal_client_id TEXT NOT NULL, -- the sender's meal; not a key, the offer outlives it
  eaten_at INTEGER NOT NULL,
  meal_type TEXT NOT NULL,
  prev_day INTEGER NOT NULL, -- 1: a night meal the sender logged on the day before
  parts INTEGER NOT NULL,
  mine INTEGER NOT NULL,
  items TEXT, -- JSON [{ before, mine, given }]; NULL once accepted or restored
  was_split INTEGER NOT NULL, -- meals.split before this split
  after_rev INTEGER NOT NULL, -- meals.edit_rev right after it
  photo_id TEXT, -- a copy in the recipient's folder
  photo_full INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'declined', 'expired', 'recalled', 'canceled')),
  expires_at INTEGER NOT NULL,
  restored_at INTEGER,
  seen_at INTEGER,
  created_at INTEGER NOT NULL,
  rev INTEGER NOT NULL, -- the sender's
  UNIQUE (from_user, client_id)
);
CREATE INDEX splits_from_rev ON splits(from_user, rev);
CREATE INDEX splits_to_status ON splits(to_user, status);
CREATE INDEX splits_photo_id ON splits(photo_id);
