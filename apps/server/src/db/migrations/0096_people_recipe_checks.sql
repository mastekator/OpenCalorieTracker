-- Whether the owner lets this person check their recipes against that person's diet (ADR-0078 §6):
-- NULL — not asked yet, 0 — "not now", 1 — allowed.
ALTER TABLE people ADD COLUMN recipe_checks INTEGER CHECK (recipe_checks IN (0, 1));
