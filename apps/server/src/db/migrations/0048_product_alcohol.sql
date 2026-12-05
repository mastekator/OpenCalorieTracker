-- food_products: a drink with alcohol does not count toward water (ADR-0051 §6).
-- Cached answers keep NULL, read as not alcoholic, until they go stale.
ALTER TABLE food_products ADD COLUMN alcohol INTEGER;
