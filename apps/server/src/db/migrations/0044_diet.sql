-- Dietary restrictions on the profile (ADR-0029 §1). They never change the norm.
ALTER TABLE profiles ADD COLUMN diet_type TEXT NOT NULL DEFAULT 'none'
  CHECK (diet_type IN ('none', 'pescatarian', 'vegetarian', 'vegan'));
ALTER TABLE profiles ADD COLUMN diet_avoid TEXT NOT NULL DEFAULT '[]'
  CHECK (json_valid(diet_avoid)); -- JSON: lactose_free | gluten_free | halal | kosher, in list order
ALTER TABLE profiles ADD COLUMN diet_custom TEXT CHECK (length(diet_custom) <= 100);
