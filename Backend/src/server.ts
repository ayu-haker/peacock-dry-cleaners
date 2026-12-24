import { createApp } from './app';
import { connectDb } from './config/db';
import { env } from './config/env';
import { startDelayWatcher } from './jobs/delayWatcher';

const DELAY_SCAN_INTERVAL_MS = 5 * 60 * 1000;

async function main(): Promise<void> {
  await connectDb();

  const app = createApp();
  const server = app.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`[server] API listening on :${env.port} (${env.nodeEnv})`);
  });

  const stopDelayWatcher = startDelayWatcher(DELAY_SCAN_INTERVAL_MS);

  const shutdown = (signal: string) => {
    // eslint-disable-next-line no-console
    console.log(`[server] received ${signal}, shutting down`);
    stopDelayWatcher();
    server.close(() => process.exit(0));
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

process.on('unhandledRejection', (reason) => {
  // eslint-disable-next-line no-console
  console.error('[fatal] unhandled rejection:', reason);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  // eslint-disable-next-line no-console
  console.error('[fatal] uncaught exception:', err);
  process.exit(1);
});

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[fatal] failed to start server:', err);
  process.exit(1);
});
