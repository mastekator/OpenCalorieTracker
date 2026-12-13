-- Supplement composition per serving, its snapshot on each mark, and per-serving composition
-- from the barcode base (ADR-0060 §3). JSON as written; NULL = no composition.
ALTER TABLE supplements ADD COLUMN composition TEXT
  CHECK (composition IS NULL OR json_valid(composition));
ALTER TABLE supplement_doses ADD COLUMN composition TEXT
  CHECK (composition IS NULL OR json_valid(composition));
ALTER TABLE food_products ADD COLUMN composition_serving TEXT
  CHECK (composition_serving IS NULL OR json_valid(composition_serving));
