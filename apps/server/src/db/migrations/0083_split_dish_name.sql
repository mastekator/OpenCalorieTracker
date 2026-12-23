-- The only dish of the meal that was split, for its sender; NULL = the whole meal (ADR-0073 §3).
ALTER TABLE splits ADD COLUMN dish_name TEXT;
