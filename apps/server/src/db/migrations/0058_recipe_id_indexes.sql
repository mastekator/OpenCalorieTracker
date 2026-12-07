-- ON DELETE SET NULL looks the children up by recipe_id when a recipe is deleted.
CREATE INDEX ready_dishes_recipe_id ON ready_dishes (recipe_id);
CREATE INDEX cooks_recipe_id ON cooks (recipe_id);
