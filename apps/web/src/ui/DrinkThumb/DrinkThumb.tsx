import { useState } from 'react';
import type { IllustrationId } from '@oct/shared';
import { useDrinkPhoto } from '../../data/DataContext';
import { usePhotoSrc } from '../../data/thumbs';
import { DishIllustration } from '../DishIllustration/DishIllustration';
import './DrinkThumb.css';

type Props = {
  /** `custom:<id>` finds the own drink's photo in the local copy; others have none. */
  drinkKey: string | null;
  /** Given: this photo, no lookup (a row tile already holds its drink). */
  photoId?: string | null;
  illustration: IllustrationId;
  size: string;
};

/**
 * An own drink's photo in a circle (ADR-0046 §4), or the illustration: no photo, a deleted
 * drink, or a photo not in the cache offline.
 */
export function DrinkThumb({ drinkKey, photoId, illustration, size }: Props) {
  const stored = useDrinkPhoto(drinkKey);
  const id = photoId === undefined ? stored : photoId;
  const [broken, setBroken] = useState<string>();
  const src = usePhotoSrc(id);
  return id && src && broken !== id ? (
    <img
      className="drink-thumb"
      style={{ width: size, height: size }}
      src={src}
      alt=""
      loading="lazy"
      onError={() => setBroken(id)}
    />
  ) : (
    <DishIllustration id={illustration} size={size} />
  );
}
