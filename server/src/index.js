// Entry point: connect everything in order, then start listening.
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { connectDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { ensureAdmin } from './auth/users.js';
import { setUpMatches } from './match/setup.js';
import { createWebApp } from './web-app.js';

try {
  process.loadEnvFile(); // reads .env into process.env
} catch (error) {
  // No .env file is normal in production, where the host sets the variables.
  if (error.code !== 'ENOENT') throw error;
}

const config = loadConfig();
const db = await connectDatabase(config);

await runMigrations(db);
if (config.admin) await ensureAdmin(db, config.admin);

const matches = await setUpMatches({ db, intervalMs: config.ballIntervalMs });
const webApp = await createWebApp(config);
const app = createApp({ db, config, features: matches.features, webApp });
const server = app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`Krikbuzz Live is running on http://localhost:${config.port}`);
  matches.runner.start();
});
matches.hub.attach(server);

// Hosts send SIGTERM before replacing the server. Stop the match, finish open
// requests, and only then let go of the database.
async function shutDown() {
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang
  await matches.stop();
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
