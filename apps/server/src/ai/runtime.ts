import type { Database } from 'better-sqlite3';
import { isLocalAiHost, providerKey, type AiSource } from '@oct/shared';
import type { User } from '../auth/session.js';
import type { Config } from '../config.js';
import type { Secrets } from '../secrets.js';
import { createChatgptAuth, type ChatgptAuth } from './chatgpt.js';
import { createModel, type AiModel } from './model.js';
import { ownAiRow, ownModel } from './own.js';
import { userKeysAllowed, type AiSettings } from './settings.js';
import { markOwnModel, setActiveModel, setFallbackModel } from './status.js';

export interface ActiveAi {
  settings: AiSettings;
  model: AiModel;
}

/** The model for one user's data (ADR-0031 §1), with what their consent is checked against. */
export interface ResolvedAi {
  settings: Omit<AiSettings, 'source'>;
  source: AiSource;
  providerKey: string;
  /** In the admin's network: no consent is asked (ADR-0031 §5). */
  local: boolean;
  /** The model itself; an own key's is built anew on every call (ADR-0031 §2). */
  build(): Promise<AiModel>;
  /**
   * The model for period reports (ADR-0059 §5): build() without a report model, otherwise a model
   * object of its own, so its failure never pauses the photo model (the pause compares by reference).
   */
  buildReport(): Promise<AiModel>;
}

/**
 * Holder of the active model (ADR-0018 §3). Routes read current() in every request, so a request
 * started before apply() keeps its model to the end.
 */
export interface AiRuntime {
  /** Admin checks, model list and model test only: no user data goes there. */
  current(): ActiveAi | null;
  /** Every route that sends a user's data to the model takes it here (ADR-0031 §1). */
  /** Without a role, an own key's address is guarded as a non-admin's. */
  forUser(user: { id: number; role?: User['role'] }): ResolvedAi | null;
  /** The server's model for this user, whatever their own key (ADR-0052 §2). */
  serverFor(user: { role?: User['role'] }): ResolvedAi | null;
  /** `model`: one already built for these settings (by the check before saving). */
  apply(settings: AiSettings | null, model?: AiModel): Promise<void>;
  /** The fallback model (ADR-0052 §1); null without a primary one, though it stays saved (E-2). */
  fallback(): ActiveAi | null;
  applyFallback(settings: AiSettings | null, model?: AiModel): Promise<void>;
  /** The admin's ChatGPT sign-in; one per process, so refreshes are shared (ADR-0031 §4). */
  chatgpt: ChatgptAuth;
}

/** An address in the admin's network: no consent is asked (ADR-0031 §5). */
export const isLocalAi = (settings: Pick<AiSettings, 'provider' | 'baseUrl'>) =>
  settings.provider === 'openai-compatible' &&
  isLocalAiHost(settings.baseUrl ?? '');

export function createAiRuntime(
  {
    db,
    secrets,
    config,
    fetch,
  }: {
    db: Database;
    secrets: Secrets;
    config: Config;
    /** OpenAI sign-in requests; tests pass a fake. */
    fetch?: typeof globalThis.fetch;
  },
  initial: ActiveAi | null = null,
): AiRuntime {
  let active = initial;
  let fallback: ActiveAi | null = null;
  setActiveModel(active?.model ?? null);
  setFallbackModel(null);
  const chatgpt = createChatgptAuth({ db, secrets, fetch });
  const build = async (settings: AiSettings | null, built?: AiModel) => {
    // Broken AI settings must not take the server down: it falls back to manual mode.
    try {
      const model = built ?? (await createModel(settings, undefined, chatgpt));
      return settings && model ? { settings, model } : null;
    } catch (err) {
      console.error(
        `[setup] AI model could not be created (${(err as Error).name}); AI is off.`,
      );
      return null;
    }
  };
  const serverFor: AiRuntime['serverFor'] = (user) => {
    if (!active) return null;
    const { settings, model } = active;
    // One person's subscription: only the admin uses it, others get manual mode (AC-B1.8).
    if (settings.provider === 'chatgpt' && user.role !== 'admin') return null;
    return {
      settings,
      source: 'server',
      providerKey: providerKey(settings),
      local: isLocalAi(settings),
      build: async () => model,
      buildReport: async () =>
        settings.reportModel
          ? (await createModel(
              { ...settings, model: settings.reportModel },
              undefined,
              chatgpt,
            ))!
          : model,
    };
  };
  return {
    chatgpt,
    current: () => active,
    fallback: () => (active ? fallback : null),
    async applyFallback(settings, built) {
      fallback = await build(settings, built);
      setFallbackModel(fallback?.model ?? null);
    },
    serverFor,
    forUser(user) {
      // An unreadable key (another secret.key) falls back to the server's model.
      const own = userKeysAllowed(db, config)
        ? ownAiRow(db, secrets, user.id)
        : null;
      if (own && !own.keyUnreadable)
        return {
          settings: own,
          source: 'own_key',
          providerKey: providerKey(own),
          local: false,
          async build() {
            const model = await ownModel(user, own);
            markOwnModel(model, user.id);
            return model;
          },
          async buildReport() {
            if (!own.reportModel) return this.build();
            // Not marked as the user's model: its result must not become the key's status.
            return ownModel(user, { ...own, model: own.reportModel });
          },
        };
      return serverFor(user);
    },
    async apply(settings, built) {
      active = await build(settings, built);
      setActiveModel(active?.model ?? null);
    },
  };
}
