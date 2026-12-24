// First: drops root before any other module touches the filesystem (ADR-0017).
import './privileges.js';
import { join } from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createAiRuntime } from './ai/runtime.js';
import { applyUserKeysEnv, FALLBACK, getAiSettings } from './ai/settings.js';
import { ensureAdmin } from './auth/admin.js';
import {
  dataDirWritable,
  loadConfig,
  setupErrorMessages,
  setupErrors,
} from './config.js';
import { sweepClientOps } from './db/clientOps.js';
import { migrate } from './db/migrate.js';
import { openDb } from './db/open.js';
import { backfillFoodMicros } from './foods/backfill.js';
import { foodIndex } from './foods/search.js';
import { failPendingReports } from './reports/routes.js';
import { failPendingCheckins } from './checkin/routes.js';
import { sweepImports } from './imports/sweep.js';
import { sweepOauth } from './oauth/routes.js';
import { SWEEP_INTERVAL_MS, sweepPhotos } from './photos/sweep.js';
import { loadSecrets } from './secrets.js';
import { startWebhookDelivery } from './webhooks/outbox.js';

const config = loadConfig(process.env);
config.dataDirWritable = dataDirWritable(config.dataDir);
// Unwritable DATA_DIR: an empty in-memory database with no admin, only so the screen can explain.
const db = openDb(
  config.dataDirWritable ? join(config.dataDir, 'oct.sqlite') : ':memory:',
);
migrate(db);
backfillFoodMicros(
  db,
  foodIndex().map((f) => f.food),
);
failPendingReports(db);
failPendingCheckins(db);
applyUserKeysEnv(db, config);
if (config.dataDirWritable) await ensureAdmin(config, db);

// Installation problems keep the server up so the sign-in screen can explain them.
for (const error of setupErrors(config, db)) {
  const message =
    error === 'data_dir_not_writable'
      ? `${config.dataDir} is not writable for ${process.getuid?.()}:${process.getgid?.()}; set PUID/PGID or the folder permissions.`
      : setupErrorMessages[error];
  console.error(`[setup] ${error}: ${message}`);
}

const secrets = loadSecrets(config.dataDirWritable ? config.dataDir : null);
const ai = createAiRuntime({ db, secrets, config });
await ai.apply(getAiSettings(config, db, secrets));
await ai.applyFallback(getAiSettings(config, db, secrets, FALLBACK));

// A failed sweep is retried next hour; it must not take the server down.
const sweep = () =>
  Promise.all([
    sweepPhotos(db, config.dataDir, Date.now()).catch((err) =>
      console.error(`[photos] sweep failed: ${(err as Error).message}`),
    ),
    sweepImports(db, config.dataDir, Date.now()).catch((err) =>
      console.error(`[imports] sweep failed: ${(err as Error).message}`),
    ),
    Promise.resolve()
      .then(() => sweepOauth(db, Date.now()))
      .catch((err) =>
        console.error(`[oauth] sweep failed: ${(err as Error).message}`),
      ),
    Promise.resolve()
      .then(() => sweepClientOps(db, Date.now()))
      .catch((err) =>
        console.error(`[client ops] sweep failed: ${(err as Error).message}`),
      ),
  ]);
if (config.dataDirWritable) {
  void sweep();
  setInterval(sweep, SWEEP_INTERVAL_MS).unref();
  startWebhookDelivery({ db, config, secrets });
}

serve(
  {
    fetch: createApp({ config, db, ai, secrets }).fetch,
    port: config.port,
    hostname: config.host,
  },
  (info) => {
    console.log(
      `[info] server listening on http://${info.address}:${info.port}`,
    );
  },
);
