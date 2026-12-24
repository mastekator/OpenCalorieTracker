-- A fridge opened to a linked person (ADR-0075 §1, §4). `user_id` of an item or a dish stays whose
-- fridge it is in; `added_by` is who put it there, NULL once their account is gone.
ALTER TABLE people ADD COLUMN share_fridge INTEGER NOT NULL DEFAULT 0;
ALTER TABLE fridge_items ADD COLUMN added_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
ALTER TABLE ready_dishes ADD COLUMN added_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
-- Whose fridge a cook wrote off from; `user_id` is who cooked.
ALTER TABLE cooks ADD COLUMN fridge_user_id INTEGER REFERENCES users (id) ON DELETE CASCADE;
UPDATE fridge_items SET added_by = user_id;
UPDATE ready_dishes SET added_by = user_id;
UPDATE cooks SET fridge_user_id = user_id;
CREATE INDEX cooks_fridge_cooked ON cooks (fridge_user_id, cooked_at);
