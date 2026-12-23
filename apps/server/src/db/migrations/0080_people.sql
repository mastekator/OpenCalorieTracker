-- Links between two users (ADR-0072 §1): row (A, B) says what A shares with B. Both rows live and die together.
CREATE TABLE people (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  person_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  share_dishes INTEGER NOT NULL DEFAULT 1,
  last_shared_at INTEGER,
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, person_id),
  CHECK (user_id <> person_id)
);
CREATE INDEX people_person_id ON people(person_id);

-- One-time invitation codes (ADR-0072 §2); only the SHA-256 of a code is stored.
CREATE TABLE people_invites (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash BLOB NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  revoked_at INTEGER
);
CREATE INDEX people_invites_user_id ON people_invites(user_id);

ALTER TABLE users ADD COLUMN people_rev INTEGER NOT NULL DEFAULT 0;
