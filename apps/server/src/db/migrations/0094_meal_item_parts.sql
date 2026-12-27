-- A dish with parts (ADR-0084 §1): rows of a meal with the same part_of_id are one dish; NULL — an ordinary row.
ALTER TABLE meal_items ADD COLUMN part_of_id TEXT;
ALTER TABLE meal_items ADD COLUMN part_of_name TEXT;
-- nameKey() of the name: remembered pictures and «As last time».
ALTER TABLE meal_items ADD COLUMN part_of_key TEXT;
-- Only when picked by hand.
ALTER TABLE meal_items ADD COLUMN part_of_illustration TEXT;
CREATE INDEX meal_items_part_of_key ON meal_items (part_of_key) WHERE part_of_key IS NOT NULL;
