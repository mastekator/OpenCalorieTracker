import type { Drink, Meal, Recipe } from '@oct/shared';
import { DEMO } from '../demo/flag';
import { demoPhotoUrl } from '../demo/photos';
import { NATIVE } from '../native/flag';

export const THUMBS_CACHE = 'thumbs-v1';

/** Every photo the diary, the kitchen and the drinks row show: meal, recipe, step and own drink photos. */
export const photoIds = (
  meals: Meal[],
  recipes: Recipe[],
  drinks: Drink[] = [],
) => [
  ...meals.flatMap((m) => (m.photo ? [m.photo.id] : [])),
  ...recipes.flatMap((r) =>
    [r.photoId, ...r.steps.map((s) => s.photoId)].filter(
      (id): id is string => !!id,
    ),
  ),
  ...drinks.flatMap((d) => (d.photoId ? [d.photoId] : [])),
];

/** Photo URL; no size is the thumbnail the SW's CacheFirst route keeps (ADR-0008). */
export const thumbUrl = (photoId: string, size?: 'preview' | 'full') =>
  DEMO
    ? demoPhotoUrl(photoId)
    : `/api/photos/${encodeURIComponent(photoId)}${size ? `?size=${size}` : ''}`;

/**
 * Fetches missing thumbnails into the service worker's cache, one at a time, so the
 * diary and recipes show photos offline (ADR-0011 §2, ADR-0023 §4).
 */
export async function prefetchThumbs(ids: string[]) {
  // The demo has no /api/photos: its photos are build files and object URLs (ADR-0043 §3).
  // The app build has no service worker: the cache would keep the app shell's answers, not photos.
  if (DEMO || NATIVE || typeof caches === 'undefined') return;
  const cache = await caches.open(THUMBS_CACHE);
  for (const id of ids) {
    const url = thumbUrl(id);
    try {
      if (!(await cache.match(url))) await cache.add(url);
    } catch {
      // Offline or the photo is gone: the next pull tries again.
    }
  }
}
