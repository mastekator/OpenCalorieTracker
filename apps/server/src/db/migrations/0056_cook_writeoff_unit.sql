-- A write-off remembers the item's unit, so undo skips an item whose unit changed since (null = older rows, returned as before).
ALTER TABLE cook_writeoffs ADD COLUMN unit TEXT CHECK (unit IN ('g', 'ml', 'pcs'));

-- ON DELETE SET NULL looks the children up by fridge_item_id.
CREATE INDEX cook_writeoffs_fridge_item_id ON cook_writeoffs (fridge_item_id);
CREATE INDEX recipe_ingredients_fridge_item_id ON recipe_ingredients (fridge_item_id);
