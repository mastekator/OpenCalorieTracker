import type { Database } from 'better-sqlite3';
import type { Config } from '../config.js';
import type { Secrets } from '../secrets.js';

export const aiProviders = [
  'google',
  'openai',
  'anthropic',
  'openrouter',
  'openai-compatible',
  'chatgpt',
] as const;
export type AiProvider = (typeof aiProviders)[number];

export interface AiSettings {
  provider: AiProvider;
  model: string;
  apiKey: string | undefined;
  baseUrl: string | undefined;
  source: 'env' | 'admin';
  /** The model for period reports (ADR-0059 §5); unset: the photo model. */
  reportModel?: string | null;
}

/** Encryption purpose of ai_settings.api_key_enc (ADR-0018 §1). */
export const API_KEY_PURPOSE = 'ai_settings.api_key';

/** Where one of the server's two models is kept: its table, key purpose and env (ADR-0052 §1). */
export interface AiSlot {
  table: 'ai_settings' | 'ai_fallback';
  purpose: string;
  env: (config: Config) => Config['aiFallback'];
  /** Env name prefix and the name in log lines. */
  prefix: string;
  name: string;
}

export const PRIMARY: AiSlot = {
  table: 'ai_settings',
  purpose: API_KEY_PURPOSE,
  env: (config) => config.ai,
  prefix: 'AI_',
  name: 'AI',
};

export const FALLBACK: AiSlot = {
  table: 'ai_fallback',
  purpose: 'ai_fallback.api_key',
  env: (config) => config.aiFallback,
  prefix: 'AI_FALLBACK_',
  name: 'fallback AI',
};

/** The admin's saved row (ADR-0018 §2); keyUnreadable when its key does not decrypt (E-2). */
export function savedAiRow(
  db: Database,
  secrets: Secrets,
  slot: AiSlot = PRIMARY,
) {
  const row = db
    .prepare(
      `SELECT provider, model, base_url, api_key_enc, api_key_last4, rev, ${slot === PRIMARY ? 'report_model' : 'NULL AS report_model'} FROM ${slot.table}`,
    )
    .get() as
    | {
        provider: AiProvider;
        model: string;
        base_url: string | null;
        api_key_enc: string | null;
        api_key_last4: string | null;
        rev: number;
        report_model: string | null;
      }
    | undefined;
  if (!row) return null;
  const apiKey =
    row.api_key_enc === null
      ? undefined
      : (secrets.open(row.api_key_enc, slot.purpose) ?? null);
  return {
    provider: row.provider,
    model: row.model,
    baseUrl: row.base_url ?? undefined,
    apiKey: apiKey ?? undefined,
    keyLast4: row.api_key_last4,
    rev: row.rev,
    keyUnreadable: apiKey === null,
    reportModel: row.report_model,
  };
}

/**
 * The single place that knows where AI settings come from (ADR-0005, ADR-0018 §2): AI_* in env
 * win whole; otherwise the admin's saved row; null means manual mode. Without db only env is read.
 * `slot` picks the primary model or the fallback (AI_FALLBACK_*, ai_fallback; ADR-0052 §1).
 */
export function getAiSettings(
  config: Config,
  db?: Database,
  secrets?: Secrets,
  slot: AiSlot = PRIMARY,
): AiSettings | null {
  const { provider, model, apiKey, baseUrl } = slot.env(config);
  const { prefix, name } = slot;
  if (!provider) {
    const saved = db && secrets ? savedAiRow(db, secrets, slot) : null;
    if (!saved) return null;
    if (saved.keyUnreadable) {
      console.error(
        `[setup] The saved ${name} provider key cannot be decrypted (secret.key changed?); ${name} is off until the admin enters it again.`,
      );
      return null;
    }
    return {
      provider: saved.provider,
      model: saved.model,
      apiKey: saved.apiKey,
      baseUrl: saved.baseUrl,
      source: 'admin',
      reportModel: saved.reportModel,
    };
  }
  // A half-configured provider keeps the app running in manual mode.
  if (!model) {
    console.error(
      `[setup] ${prefix}PROVIDER is set but ${prefix}MODEL is not; ${name} is off.`,
    );
    return null;
  }
  if (provider === 'openai-compatible' && !baseUrl) {
    console.error(
      `[setup] ${prefix}PROVIDER=openai-compatible needs ${prefix}BASE_URL; ${name} is off.`,
    );
    return null;
  }
  return { provider, model, apiKey, baseUrl, source: 'env' };
}

/** host:port of the base URL only: no path, query or user:pass@ (ADR-0013). */
export function baseUrlHost(settings: { baseUrl?: string } | null) {
  return settings?.baseUrl ? (URL.parse(settings.baseUrl)?.host ?? null) : null;
}

/** Refinements per meal per edit session (ADR-0020 §6); null means no limit. */
export function refineLimit(db: Database) {
  const row = db
    .prepare('SELECT refine_per_session AS n FROM ai_limits')
    .get() as { n: number | null } | undefined;
  return row?.n ?? null;
}

/** Whether users may use their own AI key; ALLOW_USER_AI_KEYS wins over the admin's switch (ADR-0031 §2). */
export function userKeysAllowed(db: Database, config: Pick<Config, 'ai'>) {
  return (
    config.ai.userKeys ??
    db.prepare('SELECT allow_user_keys FROM instance_ai').pluck().get() !== 0
  );
}

/** Deletes every saved own key and re-arms the "keys were turned off" notice for their owners; returns how many. */
export function deleteOwnKeys(db: Database) {
  return db.transaction(() => {
    db.prepare(
      'UPDATE users SET ai_notice_seen = 0 WHERE id IN (SELECT user_id FROM user_ai_settings)',
    ).run();
    return db.prepare('DELETE FROM user_ai_settings').run().changes;
  })();
}

/** ALLOW_USER_AI_KEYS=false deletes saved keys at startup, as the admin's switch does (ADR-0031 §2). */
export function applyUserKeysEnv(db: Database, config: Pick<Config, 'ai'>) {
  if (config.ai.userKeys !== false) return;
  const deleted = deleteOwnKeys(db);
  if (deleted)
    console.log(
      `[info] ${deleted} own AI keys deleted: ALLOW_USER_AI_KEYS=false`,
    );
}

/** The admin turned own keys off and deleted this user's key, and the user has not opened AI settings since. */
export function userKeysDisabledNotice(
  db: Database,
  config: Pick<Config, 'ai'>,
  userId: number,
) {
  return (
    !userKeysAllowed(db, config) &&
    db
      .prepare('SELECT ai_notice_seen FROM users WHERE id = ?')
      .pluck()
      .get(userId) === 0
  );
}
