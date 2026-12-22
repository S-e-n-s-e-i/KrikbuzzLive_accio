// Entry point: connect everything in order, then start listening.
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { connectDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { ensureAdmin } from './auth/users.js';
import { demoMatch } from './match/demo-match.js';
import { createMatchRunner } from './match/runner.js';
import { createHub } from './realtime/hub.js';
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

const demoRunner = await createMatchRunner({
  db,
  match: demoMatch,
  intervalMs: config.ballIntervalMs,
});
const runners = new Map([[demoMatch.id, demoRunner]]);

const webApp = await createWebApp(config);
const app = createApp({ db, config, runners, webApp });
const hub = createHub({ runners });
const server = app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`Krikbuzz Live is running on http://localhost:${config.port}`);
  demoRunner.start();
});

hub.attach(server);

// Hosts send SIGTERM before replacing the server. Stop bowling, tell fans to
// reconnect, finish open requests, and only then let go of the database.
async function shutDown() {
  setTimeout(() => process.exit(1), 10_000).unref(); // never hang
  await demoRunner.stop();
  hub.close();
  server.close(async () => {
    await db.close();
    process.exit(0);
  });
  server.closeIdleConnections();
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
