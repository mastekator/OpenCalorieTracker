-- Fiber and micronutrients (ADR-0053 §2, §4): JSON snapshots { fiberG, sodiumMg, ... }, null = unknown.
ALTER TABLE meal_items ADD COLUMN micros TEXT
  CHECK (micros IS NULL OR json_valid(micros));
ALTER TABLE recipe_ingredients ADD COLUMN micros TEXT
  CHECK (micros IS NULL OR json_valid(micros));
ALTER TABLE food_products ADD COLUMN micros_100 TEXT
  CHECK (micros_100 IS NULL OR json_valid(micros_100));
ALTER TABLE users ADD COLUMN micros_enabled INTEGER NOT NULL DEFAULT 0;
