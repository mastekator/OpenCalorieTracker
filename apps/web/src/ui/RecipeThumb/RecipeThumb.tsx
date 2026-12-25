import { useState } from 'react';
import { matchIllustration, type Recipe } from '@oct/shared';
import { usePhotoSrc } from '../../data/thumbs';
import { DishIllustration } from '../DishIllustration/DishIllustration';
import './RecipeThumb.css';

/** A recipe's photo, or its illustration when it has none or the photo fails to load. */
export function RecipeThumb({
  recipe,
}: {
  /** `personId`: whose recipe it is, when not the user's own. */
  recipe: Pick<Recipe, 'name' | 'photoId'> & { personId?: number };
}) {
  // A photo not in the cache offline falls back to the illustration, as in MealRow.
  const [broken, setBroken] = useState(false);
  const src = usePhotoSrc(recipe.photoId, undefined, recipe.personId);
  return src && !broken ? (
    <img
      className="recipe-thumb"
      src={src}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
    />
  ) : (
    <DishIllustration
      id={matchIllustration(recipe.name)}
      size="var(--thumb-size)"
    />
  );
}
