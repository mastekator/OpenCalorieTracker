-- Recipes opened to a linked person, read-only (ADR-0075 §1-§3).
ALTER TABLE people ADD COLUMN share_recipes INTEGER NOT NULL DEFAULT 0;
ALTER TABLE recipes ADD COLUMN hidden INTEGER NOT NULL DEFAULT 0;
-- Grow only on changes another person can see; sync_rev would show when the owner eats.
ALTER TABLE users ADD COLUMN recipes_rev INTEGER NOT NULL DEFAULT 0;
ALTER TABLE recipes ADD COLUMN share_rev INTEGER NOT NULL DEFAULT 0;
-- Numbered by id, not by rev: the order of rev is the order the recipes were last logged in.
UPDATE recipes SET share_rev =
  (SELECT COUNT(*) FROM recipes r WHERE r.user_id = recipes.user_id AND r.id <= recipes.id);
UPDATE users SET recipes_rev = (SELECT COUNT(*) FROM recipes r WHERE r.user_id = users.id);
