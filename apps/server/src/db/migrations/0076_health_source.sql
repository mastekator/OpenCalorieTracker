-- Where a weighing or a drink entry came from (ADR-0066 §1): the id of the sample in Apple Health
-- ("hk:<uuid>") or Health Connect ("hc:<id>"); NULL — entered in OCT.
ALTER TABLE weighings ADD COLUMN health_id TEXT;
-- Came from Health and was edited in OCT: counts as entered by hand from then on.
ALTER TABLE weighings ADD COLUMN health_edited INTEGER NOT NULL DEFAULT 0;
ALTER TABLE drink_entries ADD COLUMN health_id TEXT;
ALTER TABLE drink_entries ADD COLUMN health_edited INTEGER NOT NULL DEFAULT 0;
