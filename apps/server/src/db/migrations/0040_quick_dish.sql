-- Quick dishes (ADR-0044 §1): only kcal and macros, no grams and no unit. SQLite cannot change
-- NOT NULL or a CHECK in place, so the table is rebuilt (as 0039).
CREATE TABLE meal_items_new (
  id INTEGER PRIMARY KEY,
  meal_id INTEGER NOT NULL REFERENCES meals (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  grams REAL,
  kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN
    ('ai', 'manual', 'history', 'recipe', 'barcode', 'label', 'import', 'api', 'food', 'quick')),
  ai_provider TEXT,
  ai_model TEXT,
  confidence REAL,
  illustration TEXT, -- manual choice on this dish; NULL = automatic
  recipe_id INTEGER REFERENCES recipes (id) ON DELETE SET NULL,
  barcode TEXT, -- normalized GTIN
  unit TEXT DEFAULT 'g' CHECK (unit IN ('g', 'ml')),
  ai_grams REAL,
  food_id TEXT, -- usda:<fdc_id>; the dish stays a snapshot
  CHECK ((source = 'quick') = (grams IS NULL)),
  CHECK ((source = 'quick') = (unit IS NULL))
);
INSERT INTO meal_items_new (id, meal_id, position, name, name_key, grams, kcal, protein_g, fat_g,
  carbs_g, source, ai_provider, ai_model, confidence, illustration, recipe_id, barcode, unit, ai_grams, food_id)
SELECT id, meal_id, position, name, name_key, grams, kcal, protein_g, fat_g,
  carbs_g, source, ai_provider, ai_model, confidence, illustration, recipe_id, barcode, unit, ai_grams, food_id
FROM meal_items;
DROP TABLE meal_items;
ALTER TABLE meal_items_new RENAME TO meal_items;
CREATE INDEX meal_items_meal_id ON meal_items (meal_id);
CREATE INDEX meal_items_name_key ON meal_items (name_key);
CREATE INDEX meal_items_recipe_id ON meal_items (recipe_id);
