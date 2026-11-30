-- Dish and ingredient source 'food' with its food database link (ADR-0042 §5). SQLite cannot
-- change a CHECK in place, so both tables are rebuilt as they stand now (see 0026, 0027, 0034).
CREATE TABLE meal_items_new (
  id INTEGER PRIMARY KEY,
  meal_id INTEGER NOT NULL REFERENCES meals (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  grams REAL NOT NULL,
  kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  source TEXT NOT NULL
    CHECK (source IN ('ai', 'manual', 'history', 'recipe', 'barcode', 'label', 'import', 'api', 'food')),
  ai_provider TEXT,
  ai_model TEXT,
  confidence REAL,
  illustration TEXT, -- manual choice on this dish; NULL = automatic
  recipe_id INTEGER REFERENCES recipes (id) ON DELETE SET NULL,
  barcode TEXT, -- normalized GTIN
  unit TEXT NOT NULL DEFAULT 'g' CHECK (unit IN ('g', 'ml')),
  ai_grams REAL,
  food_id TEXT -- usda:<fdc_id>; the dish stays a snapshot
);
INSERT INTO meal_items_new (id, meal_id, position, name, name_key, grams, kcal, protein_g, fat_g,
  carbs_g, source, ai_provider, ai_model, confidence, illustration, recipe_id, barcode, unit, ai_grams)
SELECT id, meal_id, position, name, name_key, grams, kcal, protein_g, fat_g,
  carbs_g, source, ai_provider, ai_model, confidence, illustration, recipe_id, barcode, unit, ai_grams
FROM meal_items;
DROP TABLE meal_items;
ALTER TABLE meal_items_new RENAME TO meal_items;
CREATE INDEX meal_items_meal_id ON meal_items (meal_id);
CREATE INDEX meal_items_name_key ON meal_items (name_key);
CREATE INDEX meal_items_recipe_id ON meal_items (recipe_id);

CREATE TABLE recipe_ingredients_new (
  id INTEGER PRIMARY KEY,
  recipe_id INTEGER NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  name TEXT NOT NULL,
  grams REAL NOT NULL, -- 0 allowed (salt, spices)
  kcal REAL NOT NULL,
  protein_g REAL NOT NULL,
  fat_g REAL NOT NULL,
  carbs_g REAL NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'history', 'ai', 'barcode', 'food')),
  unit TEXT NOT NULL DEFAULT 'g' CHECK (unit IN ('g', 'ml')),
  food_id TEXT
);
INSERT INTO recipe_ingredients_new (id, recipe_id, position, name, grams, kcal, protein_g, fat_g,
  carbs_g, source, unit)
SELECT id, recipe_id, position, name, grams, kcal, protein_g, fat_g, carbs_g, source, unit
FROM recipe_ingredients;
DROP TABLE recipe_ingredients;
ALTER TABLE recipe_ingredients_new RENAME TO recipe_ingredients;
CREATE INDEX recipe_ingredients_recipe_id ON recipe_ingredients (recipe_id);
