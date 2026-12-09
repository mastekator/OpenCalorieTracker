import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { AppDeps } from '../app.js';
import { tokenHash } from './session.js';

export const NATIVE_CODE_TTL = 60 * 1000;

/** A one-time code for the app to exchange for a session (ADR-0048 §3). */
export function issueNativeCode(
  db: AppDeps['db'],
  userId: number,
  challenge: string,
  passkeyId: number | bigint | null = null,
) {
  const now = Date.now();
  // No scheduler: expired codes go when the next one is issued.
  db.prepare('DELETE FROM native_codes WHERE expires_at <= ?').run(now);
  const code = randomBytes(32).toString('base64url');
  db.prepare(
    `INSERT INTO native_codes (code_hash, user_id, challenge, expires_at, passkey_id)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(tokenHash(code), userId, challenge, now + NATIVE_CODE_TTL, passkeyId);
  return code;
}

/** Whose code it is, if it is live and the verifier fits; the code is spent whatever the answer. */
export function redeemNativeCode(
  db: AppDeps['db'],
  code: string,
  verifier: string,
) {
  const row = db
    .prepare(
      `DELETE FROM native_codes WHERE code_hash = ?
       RETURNING user_id AS userId, challenge, expires_at AS expiresAt, passkey_id AS passkeyId`,
    )
    .get(tokenHash(code)) as
    | {
        userId: number;
        challenge: string;
        expiresAt: number;
        passkeyId: number | null;
      }
    | undefined;
  if (!row || row.expiresAt <= Date.now()) return undefined;
  const given = createHash('sha256').update(verifier).digest();
  const expected = Buffer.from(row.challenge, 'base64url');
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return undefined;
  }
  return row;
}
