-- AUTOINCREMENT: the id of a deleted dish is never given out again, a shared kitchen may still
-- refer to it (ADR-0075 §5). SQLite cannot add it in place, so the table is rebuilt (see
-- 0074_weighings_import); the runner turns foreign keys off and checks them before the commit.
CREATE TABLE ready_dishes_new (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  recipe_id INTEGER REFERENCES recipes (id) ON DELETE SET NULL, -- a deleted recipe keeps the dish
  name TEXT NOT NULL,
  kcal_100 REAL NOT NULL,
  protein_100 REAL NOT NULL,
  fat_100 REAL NOT NULL,
  carbs_100 REAL NOT NULL,
  serving_g REAL, -- NULL: the recipe had no servings
  initial_g REAL NOT NULL CHECK (initial_g > 0),
  adjust_g REAL NOT NULL DEFAULT 0, -- "Edit what's left"
  cooked_at INTEGER NOT NULL,
  discarded_at INTEGER, -- NULL: still in leftovers
  rev INTEGER NOT NULL,
  micros_100 TEXT CHECK (micros_100 IS NULL OR json_valid(micros_100))
);
INSERT INTO ready_dishes_new (id, user_id, recipe_id, name, kcal_100, protein_100, fat_100, carbs_100,
  serving_g, initial_g, adjust_g, cooked_at, discarded_at, rev, micros_100)
SELECT id, user_id, recipe_id, name, kcal_100, protein_100, fat_100, carbs_100,
  serving_g, initial_g, adjust_g, cooked_at, discarded_at, rev, micros_100
FROM ready_dishes;
DROP TABLE ready_dishes;
ALTER TABLE ready_dishes_new RENAME TO ready_dishes;
CREATE INDEX ready_dishes_user_rev ON ready_dishes (user_id, rev);
CREATE INDEX ready_dishes_recipe_id ON ready_dishes (recipe_id);
