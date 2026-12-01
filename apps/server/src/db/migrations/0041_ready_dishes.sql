-- Ready dishes (ADR-0047 §1): a cooked dish kept as leftovers. Snapshot of the recipe at cooking
-- time; the left grams are counted by the client from the diary. Never deleted, only discarded.
CREATE TABLE ready_dishes (
  id INTEGER PRIMARY KEY,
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
  rev INTEGER NOT NULL
);
CREATE INDEX ready_dishes_user_rev ON ready_dishes (user_id, rev);
ALTER TABLE meal_items ADD COLUMN ready_dish_id INTEGER REFERENCES ready_dishes (id) ON DELETE SET NULL;
CREATE INDEX meal_items_ready_dish_id ON meal_items (ready_dish_id);
