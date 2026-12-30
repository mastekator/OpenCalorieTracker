import { useEffect, useState } from 'react';
import type { Drink, DrinkEntry, Meal, Recipe } from '@oct/shared';
import { apiFetch } from '../api/client';
import { DEMO } from '../demo/flag';
import { demoPhotoUrl } from '../demo/photos';
import { NATIVE } from '../native/flag';

export const THUMBS_CACHE = 'thumbs-v1';

/** Every photo the diary, the kitchen and the drinks row show, each once: meal, recipe, step, own drink and drink entry photos. */
export const photoIds = (
  meals: Meal[],
  recipes: Recipe[],
  drinks: Drink[] = [],
  entries: DrinkEntry[] = [],
) => [
  ...new Set([
    ...meals.flatMap((m) => (m.photo ? [m.photo.id] : [])),
    ...recipes.flatMap((r) =>
      [r.photoId, ...r.steps.map((s) => s.photoId)].filter(
        (id): id is string => !!id,
      ),
    ),
    ...drinks.flatMap((d) => (d.photoId ? [d.photoId] : [])),
    // One shot can be on several entries (ADR-0091).
    ...entries.flatMap((e) => (e.photo ? [e.photo.id] : [])),
  ]),
];

/**
 * Which photo: `offer` is the preview of a waiting offer, an address no cache keeps, as the photo
 * must be gone once the offer is closed (ADR-0073 §6).
 */
type PhotoSize = 'preview' | 'full' | 'offer';

/**
 * Photo URL; no size is the thumbnail the SW's CacheFirst route keeps (ADR-0008). `personId`: from a
 * recipe of that person, an address no cache keeps, as the photo must be gone with the access (ADR-0075 §3).
 */
export const thumbUrl = (
  photoId: string,
  size?: PhotoSize,
  personId?: number,
) =>
  DEMO
    ? demoPhotoUrl(photoId)
    : `/api/${personId === undefined ? '' : `people/${personId}/`}photos/${encodeURIComponent(photoId)}${size ? `?size=${size === 'offer' ? 'preview&offer=1' : size}` : ''}`;

/**
 * Fetches missing thumbnails into the service worker's cache, one at a time, so the
 * diary and recipes show photos offline (ADR-0011 §2, ADR-0023 §4).
 */
export async function prefetchThumbs(ids: string[]) {
  // The demo has no /api/photos: its photos are build files and object URLs (ADR-0043 §3).
  if (DEMO || typeof caches === 'undefined') return;
  const cache = await caches.open(THUMBS_CACHE);
  for (const id of ids) {
    const url = thumbUrl(id);
    try {
      // The app build: a relative URL is the app shell, not the server (ADR-0048 §1).
      if (NATIVE) await nativePhoto(url);
      else if (!(await cache.match(url))) await cache.add(url);
    } catch {
      // Offline or the photo is gone: the next pull tries again.
    }
  }
}

/** An `<img>` src that fails at once, so the existing fallback shows; no network, no token. */
export const BROKEN_SRC = 'data:,';

/**
 * The app build's photo (ADR-0048 §1, §3): from `thumbs-v1`, else a Bearer fetch of the saved
 * server; everything but `size=full`, offers, photos of other people's recipes and the model test's is kept for offline, as the SW keeps it in the web build.
 */
async function nativePhoto(path: string, signal?: AbortSignal) {
  const cache =
    /^\/api\/(people|admin)\/|size=full$|offer=1$/.test(path) ||
    typeof caches === 'undefined'
      ? undefined
      : await caches.open(THUMBS_CACHE);
  const hit = await cache?.match(path);
  if (hit) return hit;
  const res = await apiFetch(path, { signal });
  if (res.status !== 200) throw new Error(`photo ${res.status}`);
  const blob = await res.blob();
  // Rebuilt: the cross-origin answer's CORS and Vary headers can break put or a later match.
  const kept = new Response(blob, {
    headers: { 'Content-Type': blob.type },
  });
  await cache?.put(path, kept.clone()).catch(() => {});
  return kept;
}

/**
 * `thumbUrl` for an `<img>`. In the app build an `<img>` cannot send Bearer, so the photo
 * comes as an object URL, revoked on unmount or another photo; undefined while it loads.
 */
export function usePhotoSrc(
  photoId: string | null | undefined,
  size?: PhotoSize,
  personId?: number,
) {
  const url = photoId ? thumbUrl(photoId, size, personId) : undefined;
  // NATIVE is a build constant: the hook order never changes, other builds drop the branch.
  if (!NATIVE) return url;
  return useNativePhotoSrc(url);
}

/** `usePhotoSrc` for a server photo that is not the diary's, by its path; leaving stops the request. */
export function usePathSrc(path: string) {
  if (!NATIVE) return path;
  return useNativePhotoSrc(path, true);
}

/**
 * The viewer's full photo: undefined stops the request, the same `url` after that asks again.
 * `attempt` counts the failed ones: browsers join a new `<img>` to a hung request of the same address.
 */
export function useFullPhotoSrc(url: string | undefined, attempt: number) {
  // Anything else (a queued photo, an offer's preview, the demo) is ready to show.
  const remote = url?.startsWith('/api/');
  if (!NATIVE) return remote && attempt ? `${url}&retry=${attempt}` : url;
  const src = useNativePhotoSrc(remote ? url : undefined, true);
  return remote ? src : url;
}

/** `abortable`: leaving stops the request; without it a thumbnail still gets into the cache. */
function useNativePhotoSrc(path: string | undefined, abortable = false) {
  const [loaded, setLoaded] = useState<{ path: string; src: string }>();
  useEffect(() => {
    if (!path) return;
    let live = true;
    let url: string | undefined;
    const request = new AbortController();
    nativePhoto(path, abortable ? request.signal : undefined)
      .then((res) => res.blob())
      .then(
        (blob) => {
          if (!live) return;
          url = URL.createObjectURL(blob);
          setLoaded({ path, src: url });
        },
        () => live && setLoaded({ path, src: BROKEN_SRC }),
      );
    return () => {
      live = false;
      request.abort();
      if (url) URL.revokeObjectURL(url);
      // Revoked: the same photo opened again must not start with it.
      setLoaded(undefined);
    };
  }, [path, abortable]);
  return path && loaded?.path === path ? loaded.src : undefined;
}
