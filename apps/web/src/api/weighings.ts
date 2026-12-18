import { z } from 'zod';
import type { Db } from '../data/db';
import { pull } from '../data/sync';
import { api } from './client';

/** «Delete weigh-ins from Health»: the unedited ones from Health, sent straight like energy (ADR-0066 §1). */
export async function deleteHealthWeighings(db: Db) {
  await api('/api/weighings?source=health', z.unknown(), { method: 'DELETE' });
  void pull(db).catch(() => {});
}
