-- The fridge (ADR-0055 §1): soft-deleted items seen by sync through rev, and an ingredient's link to one.
-- Cooks and their write-offs come in their own migration.

CREATE TABLE fridge_items (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  qty REAL NOT NULL CHECK (qty >= 0), -- 0 = "ran out", the row stays
  unit TEXT NOT NULL CHECK (unit IN ('g', 'ml', 'pcs')),
  piece_g REAL CHECK (piece_g > 0), -- only for pcs
  kcal_100 REAL, protein_100 REAL, fat_100 REAL, carbs_100 REAL, -- all four or none
  source TEXT NOT NULL CHECK (source IN ('manual', 'history', 'ai', 'barcode', 'food')),
  food_id TEXT,
  barcode TEXT,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  rev INTEGER NOT NULL
);
CREATE INDEX fridge_items_user_rev ON fridge_items (user_id, rev);

ALTER TABLE recipe_ingredients ADD COLUMN fridge_item_id INTEGER REFERENCES fridge_items (id) ON DELETE SET NULL;
