import { z } from 'zod';
import type { AiConsentsResponse } from '@oct/shared';
import { api } from '../api/client';

/**
 * The local copy of GET /api/ai/consents (ADR-0031 §6), one per user on this device.
 * Only a hint for screens that work offline: the server checks consent on every AI call.
 */
const key = (userId: number) => `oct.aiConsents.${userId}`;

const modelSchema = z.object({
  providerKey: z.string(),
  provider: z.string(),
  host: z.string().nullable(),
  local: z.boolean(),
});

const consentsSchema = z.object({
  consents: z.array(
    z.object({
      providerKey: z.string(),
      grantedAt: z.number(),
      body: z.boolean().nullable().optional(),
    }),
  ),
  server: modelSchema.nullable(),
  fallback: modelSchema.nullable().optional(),
}) as z.ZodType<AiConsentsResponse>;

export type FallbackModel = NonNullable<AiConsentsResponse['fallback']>;

/**
 * The server's fallback model still to ask about (ADR-0052 §7): set, not local, not the main
 * provider and not allowed yet. `afterMain`: only once the main model needs no more asking.
 */
export function fallbackToAsk(
  value: AiConsentsResponse | null,
  afterMain: boolean,
): FallbackModel | null {
  const fb = value?.fallback;
  if (!fb || fb.local || fb.providerKey === value.server?.providerKey)
    return null;
  const allowed = (key: string) =>
    value.consents.some((c) => c.providerKey === key);
  if (allowed(fb.providerKey)) return null;
  if (
    afterMain &&
    !(value.server?.local || allowed(value.server?.providerKey ?? ''))
  )
    return null;
  return fb;
}

/**
 * Whom to ask about body composition (ADR-0071 §2), the main model first: allowed providers not
 * asked about it yet. Nobody when either model already refused, or while the main model itself
 * still waits for its first consent: that sheet asks about both.
 */
export function bodyToAsk(value: AiConsentsResponse | null): FallbackModel[] {
  if (!value?.server) return [];
  const { server, fallback, consents } = value;
  const find = (m: FallbackModel) =>
    consents.find((c) => c.providerKey === m.providerKey);
  if (!server.local && !find(server)) return [];
  const models = [server];
  if (fallback && fallback.providerKey !== server.providerKey)
    models.push(fallback);
  const remote = models.filter((m) => !m.local && find(m));
  if (remote.some((m) => find(m)!.body === false)) return [];
  return remote.filter((m) => find(m)!.body == null);
}

/** null before the first load on this device, or when the copy is unreadable. */
export function readConsents(userId: number): AiConsentsResponse | null {
  try {
    return consentsSchema.parse(JSON.parse(localStorage.getItem(key(userId))!));
  } catch {
    return null;
  }
}

export const hasConsent = (userId: number, providerKey: string) =>
  !!readConsents(userId)?.consents.some((c) => c.providerKey === providerKey);

const write = (userId: number, value: AiConsentsResponse) =>
  localStorage.setItem(key(userId), JSON.stringify(value));

export async function refreshConsents(userId: number) {
  const value = await api('/api/ai/consents', consentsSchema);
  write(userId, value);
  return value;
}

/** After the server stored a consent: the copy has it at once, without another GET. */
export function addConsent(userId: number, providerKey: string) {
  const value = readConsents(userId) ?? { consents: [], server: null };
  if (!value.consents.some((c) => c.providerKey === providerKey))
    value.consents.push({ providerKey, grantedAt: Date.now() });
  write(userId, value);
}

/** After the server stored the answer about body composition (ADR-0071 §2). */
export function setConsentBody(
  userId: number,
  providerKey: string,
  body: boolean,
) {
  const value = readConsents(userId);
  if (!value) return;
  for (const c of value.consents)
    if (c.providerKey === providerKey) c.body = body;
  write(userId, value);
}

/** After the server deleted a consent (ADR-0031 §6). */
export function removeConsent(userId: number, providerKey: string) {
  const value = readConsents(userId);
  if (!value) return;
  value.consents = value.consents.filter((c) => c.providerKey !== providerKey);
  write(userId, value);
}

export const clearConsents = (userId: number) =>
  localStorage.removeItem(key(userId));
