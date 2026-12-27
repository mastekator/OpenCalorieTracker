-- Recipes checked against the user's diet, by who checked (ADR-0078 §1). The recipe itself is not touched.
CREATE TABLE recipe_checks (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  recipe_id INTEGER NOT NULL REFERENCES recipes (id) ON DELETE CASCADE,
  diet TEXT NOT NULL, -- JSON: the diet it was checked against
  items TEXT NOT NULL, -- JSON: [{ name, mark?, unclear? }]
  rev INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, recipe_id)
);
CREATE INDEX recipe_checks_user_rev ON recipe_checks (user_id, rev);
CREATE INDEX recipe_checks_recipe_id ON recipe_checks (recipe_id);
