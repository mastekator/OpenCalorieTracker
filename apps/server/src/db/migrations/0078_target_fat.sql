-- Body fat goal, % (ADR-0070 §1); NULL means no goal.
ALTER TABLE profiles ADD COLUMN target_fat_pct REAL;
