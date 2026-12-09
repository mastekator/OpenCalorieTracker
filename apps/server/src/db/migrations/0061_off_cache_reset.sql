-- food_products: the parser now reads volume and package size from OFF's free text (OCT-913).
-- Found answers were stored parsed, so they are dropped and fetched again; diary entries are snapshots.
DELETE FROM food_products WHERE status = 'found';
