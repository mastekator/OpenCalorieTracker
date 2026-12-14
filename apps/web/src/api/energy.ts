import { z } from 'zod';
import type { EnergyPutRequest } from '@oct/shared';
import type { Db } from '../data/db';
import { pull } from '../data/sync';
import { api } from './client';

// Today and Week read energy from the local copy: pull right away so they show the change.

/** Active energy from the phone's Health, sent straight, not through the outbox (ADR-0048 §7). */
export async function putEnergy(db: Db, body: EnergyPutRequest) {
  await api('/api/energy', z.undefined(), { method: 'PUT', body });
  void pull(db).catch(() => {});
}

export async function deleteEnergy(db: Db) {
  await api('/api/energy', z.undefined(), { method: 'DELETE' });
  void pull(db).catch(() => {});
}
