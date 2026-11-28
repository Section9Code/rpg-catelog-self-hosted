import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectDatabase, ensureIndexes } from './db.js';

/**
 * Starts the API: loads config, connects to MongoDB, creates indexes and listens.
 * Shuts down cleanly on SIGTERM and SIGINT so docker compose stop is quick.
 */
async function main(): Promise<void> {
  const config = loadConfig();
  const { client, db } = await connectDatabase(config.mongoUrl, config.dbName);
  await ensureIndexes(db);
  const server = createApp({ db, config }).listen(config.port, () => {
    console.log(`API listening on port ${config.port}`);
  });

  const shutdown = (signal: string): void => {
    console.log(`${signal} received, shutting down`);
    server.close(() => {
      void client.close().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});
