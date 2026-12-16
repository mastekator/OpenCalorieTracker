import { z } from 'zod';
import { packageRecognitionSchema, type Micros } from '@oct/shared';
import { api, ApiError } from '../../api/client';
import { useAiConsent } from '../ai/AiConsent';
import { ImageDecodeError, prepareImage } from '../meals/prepareImage';

/** A package table read by the AI: micros for `grams` (one serving or 100). */
export type PackRead = { micros: Micros; grams: number };

const photoSchema = z.object({ photoId: z.string() });

/**
 * «Photograph the table»: the label read without a barcode (ADR-0064 §1), only its micros
 * and grams are taken. `null`: nothing read or the read failed, the form stays manual.
 */
export function usePackRead() {
  const withConsent = useAiConsent();
  return async (file: File): Promise<PackRead | null> => {
    try {
      const blob = await prepareImage(file);
      const { photoId } = await api('/api/photos', photoSchema, {
        method: 'POST',
        body: blob,
      });
      const read = await withConsent('photo', () =>
        api(
          `/api/photos/${encodeURIComponent(photoId)}/recognize?mode=label`,
          packageRecognitionSchema,
          { method: 'POST' },
        ),
      );
      const dish = read.dishes[0];
      return dish?.micros ? { micros: dish.micros, grams: dish.grams } : null;
    } catch (err) {
      if (err instanceof ImageDecodeError || err instanceof ApiError)
        return null;
      throw err;
    }
  };
}
