-- "Data in the report" (ADR-0059 §2): send the weight and the height, age and sex to the report model.
-- Both on by default, existing users included.
ALTER TABLE users ADD COLUMN report_weight INTEGER NOT NULL DEFAULT 1;
ALTER TABLE users ADD COLUMN report_profile INTEGER NOT NULL DEFAULT 1;
