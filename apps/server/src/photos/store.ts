import { randomBytes } from 'node:crypto';
import { copyFile, mkdir, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Database } from 'better-sqlite3';
import sharp from 'sharp';
import { ApiError } from '../http/errors.js';

// One libvips thread and no operation cache: small hosts (Pi) matter more than throughput (ADR-0008).
sharp.concurrency(1);
sharp.cache(false);

export type PhotoSize = 'full' | 'preview';

/**
 * A photo already owned by a meal, another recipe or its step, another own drink, a drink
 * entry, or an offer (an accepted one's photo is the meal's, ADR-0073 §6);
 * `recipeId` / `drinkId` is the owner to skip, null for none.
 */
export const photoTaken = (
  db: Database,
  photoId: string,
  recipeId: number | null,
  drinkId: number | null = null,
) =>
  !!db
    .prepare(
      `SELECT 1 FROM meals WHERE photo_id = @p
       UNION ALL SELECT 1 FROM recipes WHERE photo_id = @p AND id IS NOT @r
       UNION ALL SELECT 1 FROM recipe_steps WHERE photo_id = @p AND recipe_id IS NOT @r
       UNION ALL SELECT 1 FROM drinks WHERE photo_id = @p AND id IS NOT @d
       UNION ALL SELECT 1 FROM drink_entries WHERE photo_id = @p
       UNION ALL SELECT 1 FROM splits WHERE photo_id = @p AND status <> 'accepted'`,
    )
    .get({ p: photoId, r: recipeId, d: drinkId });

const PHOTO_ID_RE = /^[A-Za-z0-9_-]{22}$/;
const EXT: Record<PhotoSize, string> = { full: 'jpg', preview: 'webp' };
// ~48-50 MP cameras fit; bigger inputs are decompression bombs.
const MAX_INPUT_PIXELS = 100_000_000;

const newPhotoId = () => randomBytes(16).toString('base64url');

const userDir = (dataDir: string, userId: number) =>
  join(dataDir, 'photos', String(userId));

/** Removes all of a user's photo files; used when the user is deleted. */
export const deleteUserPhotos = (dataDir: string, userId: number) =>
  rm(userDir(dataDir, userId), { recursive: true, force: true });

/** The path of a user's photo file, or null when the id is malformed (checked before any fs access). */
export function photoPath(
  dataDir: string,
  userId: number,
  photoId: string,
  size: PhotoSize,
): string | null {
  if (!PHOTO_ID_RE.test(photoId)) return null;
  return join(userDir(dataDir, userId), `${photoId}.${EXT[size]}`);
}

/** Removes the given sizes of a user's photo; a malformed id or a missing file is a no-op. */
export const removePhoto = (
  dataDir: string,
  userId: number,
  photoId: string,
  sizes: readonly PhotoSize[] = ['full', 'preview'],
) =>
  Promise.all(
    sizes.map((s) => {
      const path = photoPath(dataDir, userId, photoId, s);
      return path && rm(path, { force: true });
    }),
  );

/** Re-encodes an uploaded image in memory: upright, ≤ 1280 px, JPEG 80, no metadata (ADR-0025 §5). */
export async function normalizeJpeg(bytes: Uint8Array): Promise<Buffer> {
  try {
    // sharp writes no metadata unless asked to, so EXIF/GPS is dropped here (AC-1.4).
    return await sharp(bytes, {
      failOn: 'error',
      limitInputPixels: MAX_INPUT_PIXELS,
    })
      .rotate()
      .resize(1280, 1280, { fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
  } catch {
    throw new ApiError(400, 'photo_invalid');
  }
}

/** Re-encodes an uploaded image without metadata, stores it with a preview and returns its id. */
export async function savePhoto(
  dataDir: string,
  userId: number,
  bytes: Uint8Array,
): Promise<string> {
  const full = await normalizeJpeg(bytes);
  let preview: Buffer;
  try {
    preview = await sharp(full)
      .resize(320, 320, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 70 })
      .toBuffer();
  } catch {
    throw new ApiError(400, 'photo_invalid');
  }

  const id = newPhotoId();
  const dir = userDir(dataDir, userId);
  await mkdir(dir, { recursive: true });
  // Temp file in the same directory so rename is atomic: no half-written photo after a crash.
  const write = async (size: PhotoSize, data: Buffer) => {
    const path = photoPath(dataDir, userId, id, size)!;
    await writeFile(`${path}.tmp`, data);
    await rename(`${path}.tmp`, path);
  };
  try {
    await write('preview', preview);
    await write('full', full);
  } catch (err) {
    await Promise.all(
      (['preview', 'full'] as const).flatMap((s) => {
        const p = photoPath(dataDir, userId, id, s)!;
        return [rm(p, { force: true }), rm(`${p}.tmp`, { force: true })];
      }),
    );
    throw err;
  }
  return id;
}

/**
 * Copies a stored photo into another user's folder under a new id (ADR-0073 §3); its metadata went
 * at upload. All or nothing: a failed copy leaves no files.
 */
export async function copyPhoto(
  dataDir: string,
  from: { userId: number; photoId: string; full: boolean },
  toUser: number,
): Promise<string> {
  const id = newPhotoId();
  try {
    await mkdir(userDir(dataDir, toUser), { recursive: true });
    for (const size of from.full
      ? (['preview', 'full'] as const)
      : (['preview'] as const))
      await copyFile(
        photoPath(dataDir, from.userId, from.photoId, size)!,
        photoPath(dataDir, toUser, id, size)!,
      );
  } catch (err) {
    await removePhoto(dataDir, toUser, id).catch(() => {});
    throw err;
  }
  return id;
}
