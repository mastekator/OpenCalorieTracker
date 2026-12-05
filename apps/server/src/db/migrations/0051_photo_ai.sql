-- The model that answered for a photo (ADR-0052 §5): a saved meal's dishes take it, not the current one.
-- Written by recognition and by refine with the photo; deleted with the meal or after 30 days.

CREATE TABLE photo_ai (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  photo_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  source TEXT NOT NULL, -- server | own_key | server_fallback | server_for_own
  at INTEGER NOT NULL,
  PRIMARY KEY (user_id, photo_id)
);
