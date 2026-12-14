import { z } from 'zod';
import type { EnergyPutRequest } from '@oct/shared';
import { api } from './client';

/** Active energy from the phone's Health, sent straight, not through the outbox (ADR-0048 §7). */
export const putEnergy = (body: EnergyPutRequest) =>
  api('/api/energy', z.undefined(), { method: 'PUT', body });

export const deleteEnergy = () =>
  api('/api/energy', z.undefined(), { method: 'DELETE' });
