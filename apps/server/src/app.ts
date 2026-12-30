import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { csrf } from 'hono/csrf';
import { serveStatic } from '@hono/node-server/serve-static';
import type { Database } from 'better-sqlite3';
import {
  API_VERSION,
  MIN_CLIENT_VERSION,
  type ConfigResponse,
} from '@oct/shared';
import { accountRoutes } from './account/routes.js';
import { checkinRoutes } from './checkin/routes.js';
import { adminRoutes } from './admin/routes.js';
import { aiRoutes } from './ai/routes.js';
import { consentRoutes } from './ai/consents.js';
import { ownAiRoutes } from './ai/own.js';
import type { AiRuntime } from './ai/runtime.js';
import { authRoutes } from './auth/routes.js';
import type { ChatgptAuth } from './ai/chatgpt.js';
import { photoBarcodes, type PhotoBarcodes } from './barcodes/read.js';
import { barcodeRoutes } from './barcodes/routes.js';
import { device } from './auth/device.js';
import { passkeyRoutes } from './auth/passkeys.js';
import { dummyHash } from './auth/password.js';
import { isBearer, session } from './auth/session.js';
import { diaryRoutes } from './diary/routes.js';
import { drinkRoutes } from './drinks/routes.js';
import { supplementRoutes } from './supplements/routes.js';
import { exportRoutes } from './export/routes.js';
import { foodRoutes } from './foods/routes.js';
import { mealRoutes } from './meals/routes.js';
import { importRoutes } from './imports/routes.js';
import { illustrationRoutes } from './illustrations/routes.js';
import { integrationRoutes } from './integrations/routes.js';
import { cookRoutes } from './fridge/cooks.js';
import { fridgeRoutes } from './fridge/routes.js';
import { fridgeTransferRoutes } from './fridge/transfer.js';
import { mcpRoutes } from './mcp/server.js';
import { oauthApiRoutes, oauthRoutes } from './oauth/routes.js';
import { normAgentRoutes } from './norm-agent/routes.js';
import { peopleRoutes } from './people/routes.js';
import { photoRoutes } from './photos/routes.js';
import { profileRoutes } from './profile/routes.js';
import { publicApiRoutes } from './public-api/routes.js';
import { recipeCopyRoutes } from './recipes/copy.js';
import { recipeRoutes } from './recipes/routes.js';
import { readyDishRoutes } from './recipes/ready.js';
import { setupRoutes } from './setup/routes.js';
import { offerRoutes } from './splits/offers.js';
import { splitRoutes } from './splits/routes.js';
import { syncRoutes } from './sync/routes.js';
import { tokenAuth } from './tokens/auth.js';
import { tokenRoutes } from './tokens/routes.js';
import type { Deliver } from './webhooks/send.js';
import { webhookRoutes } from './webhooks/routes.js';
import { streakRoutes } from './streaks/routes.js';
import { weightRoutes } from './weight/routes.js';
import { energyRoutes } from './energy/routes.js';
import { reportRoutes } from './reports/routes.js';
import { setupErrors, setupMode, type Config } from './config.js';
import { page } from './page.js';
import { apiVersion } from './http/apiVersion.js';
import { appVersion as version } from './version.js';
import { ApiError, onError } from './http/errors.js';
import type { Secrets } from './secrets.js';

/** Cap for every /api/* body except photo and import uploads; JSON bodies are read whole into memory. */
export const MAX_JSON_BYTES = 64 * 1024;
const jsonLimit = bodyLimit({
  maxSize: MAX_JSON_BYTES,
  onError: () => {
    throw new ApiError(413, 'payload_too_large');
  },
});

/** The native app's web view origins: iOS and Android (ADR-0048 §3). */
export const APP_ORIGINS = ['capacitor://localhost', 'https://localhost'];

export interface AppDeps {
  config: Config;
  db: Database;
  /**
   * The active AI model, read in each request, never once per route. Routes with a user's data take
   * it through userAi() (ai.forUser() + consent); ai.current() is for admin checks only.
   */
  ai: AiRuntime;
  secrets: Secrets;
  /** Outbound HTTP (Open Food Facts); tests pass a fake. Defaults to the global fetch. */
  fetch?: typeof fetch;
  /** Webhook sender; tests pass one that allows a local receiver. */
  deliverWebhook?: Deliver;
}

/** AppDeps plus the state createApp shares between routes. */
export type RouteDeps = AppDeps & {
  /** Barcodes read from photos; one cache for the barcode and recognition routes. */
  photoBarcodes: PhotoBarcodes;
  /** The admin's ChatGPT sign-in; one per process, so refreshes are shared (ADR-0031 §4). */
  chatgpt: ChatgptAuth;
  /** Users with an AI call running now: one call per user at a time, recognize, refine and reports alike (ADR-0020 §5).
   * The day estimate and the goal chat hold locks of their own. */
  running: Set<number>;
};

export function createApp(appDeps: AppDeps) {
  const deps: RouteDeps = {
    ...appDeps,
    photoBarcodes: photoBarcodes(),
    chatgpt: appDeps.ai.chatgpt,
    running: new Set(),
  };
  const { config, db } = deps;
  const app = new Hono();
  app.onError(onError);
  // Warm up now so the first unknown-email sign-in is not slower than the rest (AC-5.2).
  void dummyHash();

  // First, so the app can read every answer, errors included. Its web view origins are fixed
  // (ADR-0048 §3); no credentials: the app signs in by bearer, cookies never cross origins.
  app.use(
    '/api/*',
    cors({
      origin: APP_ORIGINS,
      allowHeaders: [
        'Authorization',
        'Content-Type',
        'X-Api-Version',
        'X-Device-Id',
      ],
      allowMethods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'],
      exposeHeaders: ['Retry-After'],
    }),
  );
  // Then, so oversized anonymous bodies are cut before any DB work. Photo and import uploads have their own limits.
  app.use('/api/*', (c, next) =>
    c.req.method === 'POST' &&
    ['/api/photos', '/api/imports', '/api/supplements/photo'].includes(
      c.req.path,
    )
      ? next()
      : jsonLimit(c, next),
  );
  // Without a valid PUBLIC_URL no origin is trusted: mutating form-like requests get 403.
  const csrfCheck = csrf({
    origin: config.publicUrl ? [config.publicUrl] : [],
  });
  // A bearer request carries no ambient credentials (session ignores its cookies), and a foreign
  // page cannot set the header, so there is nothing to forge.
  app.use('/api/*', (c, next) => (isBearer(c) ? next() : csrfCheck(c, next)));

  app.use('/api/*', apiVersion);
  app.use('/api/*', device(config));
  app.use('/api/*', session(deps));
  // After session: a token request is the token's user, never the cookie's. Internal /api/* ignore tokens.
  app.use('/mcp', jsonLimit);
  app.use('/oauth/*', jsonLimit);
  const byToken = tokenAuth(deps);
  app.use('/api/v1/*', byToken);
  app.use('/mcp', byToken);
  app.route('/api/v1', publicApiRoutes(deps));
  app.route('/mcp', mcpRoutes(deps));
  app.route('/api', authRoutes(deps));
  app.route('/api', passkeyRoutes(deps));
  app.route('/api', setupRoutes(deps));
  app.route('/api', adminRoutes(deps));
  app.route('/api', profileRoutes(deps));
  app.route('/api', accountRoutes(deps));
  app.route('/api', peopleRoutes(deps));
  app.route('/api', recipeCopyRoutes(deps));
  app.route('/api', splitRoutes(deps));
  app.route('/api', offerRoutes(deps));
  app.route('/api', checkinRoutes(deps));
  app.route('/api', integrationRoutes(deps));
  app.route('/api', tokenRoutes(deps));
  app.route('/api', oauthApiRoutes(deps));
  app.route('/api', webhookRoutes(deps));
  app.route('/api', barcodeRoutes(deps));
  app.route('/api', foodRoutes(deps));
  app.route('/api', aiRoutes(deps));
  app.route('/api', consentRoutes(deps));
  app.route('/api', ownAiRoutes(deps));
  app.route('/api', photoRoutes(deps));
  app.route('/api', mealRoutes(deps));
  app.route('/api', recipeRoutes(deps));
  app.route('/api', readyDishRoutes(deps));
  app.route('/api', fridgeRoutes(deps));
  app.route('/api', fridgeTransferRoutes(deps));
  app.route('/api', cookRoutes(deps));
  app.route('/api', illustrationRoutes(deps));
  app.route('/api', diaryRoutes(deps));
  app.route('/api', normAgentRoutes(deps));
  app.route('/api', syncRoutes(deps));
  app.route('/api', weightRoutes(deps));
  app.route('/api', energyRoutes(deps));
  app.route('/api', drinkRoutes(deps));
  app.route('/api', supplementRoutes(deps));
  app.route('/api', streakRoutes(deps));
  app.route('/api', reportRoutes(deps));
  app.route('/api', exportRoutes(deps));
  app.route('/api', importRoutes(deps));

  app.get('/api/health', (c) => c.json({ ok: true, version }));
  app.get('/api/config', (c) =>
    c.json({
      version,
      apiVersion: API_VERSION,
      minClientVersion: MIN_CLIENT_VERSION,
      publicUrl: config.publicUrl,
      authMethods: config.authMethods,
      registration: config.registration,
      setupError: setupErrors(config, db)[0] ?? null,
      setupRequired: setupMode(config, db) === 'wizard',
    } satisfies ConfigResponse),
  );
  // Unknown API routes must 404, not fall through to the SPA's index.html.
  app.all('/api/*', () => {
    throw new ApiError(404, 'not_found');
  });

  // Before static files: /oauth/authorize checks the request, then falls through to index.html.
  app.route('/', oauthRoutes(deps));
  const index = page(config);
  // Before static files too: they would send index.html without the preview tags.
  app.get('/', index);
  app.get('/index.html', index);
  app.use('*', serveStatic({ root: config.webDist }));
  // SPA fallback: unknown non-API paths get index.html.
  app.get('*', index);
  return app;
}
