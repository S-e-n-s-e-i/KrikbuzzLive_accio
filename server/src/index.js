// Entry point: connect everything in order, then start listening.
import { loadConfig } from './config.js';
import { createApp } from './app.js';
import { connectDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { ensureAdmin } from './auth/users.js';
import { demoMatch } from './match/demo-match.js';
import { createMatchRunner } from './match/runner.js';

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

const app = createApp({ db, config, runners });
const server = app.listen(config.port, (error) => {
  if (error) throw error;
  console.log(`Krikbuzz Live is running on http://localhost:${config.port}`);
  demoRunner.start();
});

// Hosts send SIGTERM before replacing the server. Finish open requests first.
function shutDown() {
  server.close(async () => {
    await demoRunner.stop();
    await db.close();
    process.exit(0);
  });
}
process.on('SIGTERM', shutDown);
process.on('SIGINT', shutDown);
