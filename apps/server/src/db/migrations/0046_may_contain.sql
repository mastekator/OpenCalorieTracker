-- The model's "may contain" mark on an AI dish, a JSON snapshot { items, allergy } (ADR-0049 §3).
ALTER TABLE meal_items ADD COLUMN may_contain TEXT
  CHECK (may_contain IS NULL OR json_valid(may_contain));
