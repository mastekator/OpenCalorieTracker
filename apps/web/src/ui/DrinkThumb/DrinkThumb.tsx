import { useState } from 'react';
import type { IllustrationId } from '@oct/shared';
import { useDrinkPhoto, useEntryPhotoSrc } from '../../data/DataContext';
import type { StoredDrinkEntry } from '../../data/db';
import { usePhotoSrc } from '../../data/thumbs';
import { DishIllustration } from '../DishIllustration/DishIllustration';
import './DrinkThumb.css';

type Props = {
  /** `custom:<id>` finds the own drink's photo in the local copy; others have none. */
  drinkKey: string | null;
  /** Given: this photo, no lookup (a row tile already holds its drink). */
  photoId?: string | null;
  illustration: IllustrationId;
  /** A logged entry's row: its own shot comes first (ADR-0091 §5). */
  entry?: StoredDrinkEntry;
  size: string;
};

/**
 * The entry's shot in a rounded square like a meal photo, else the own drink's photo in a circle
 * (ADR-0046 §4), else the illustration: no photo, a deleted drink, or a photo that did not load.
 */
export function DrinkThumb({
  drinkKey,
  photoId,
  illustration,
  size,
  entry,
}: Props) {
  const stored = useDrinkPhoto(drinkKey);
  const shot = entry?.photo?.id ?? entry?.photoKey;
  const id = shot ?? (photoId === undefined ? stored : photoId);
  const [broken, setBroken] = useState<string>();
  const shotSrc = useEntryPhotoSrc(entry);
  const ownSrc = usePhotoSrc(shot ? undefined : id);
  const src = shot ? shotSrc : ownSrc;
  return id && src && broken !== id ? (
    <img
      className={`drink-thumb${shot ? ' drink-thumb--shot' : ''}`}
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
