/** What a fridge item is, whoever's fridge it is in: every way to write or copy one uses this list. */
export const COLS =
  'name, name_key, qty, unit, piece_g, kcal_100, protein_100, fat_100, carbs_100, source, food_id, barcode';

/** The same for a ready dish; `recipe_id` is not here, as ending the access copies only one's own. */
export const DISH_COLS =
  'name, kcal_100, protein_100, fat_100, carbs_100, micros_100, serving_g, cooked_at';
