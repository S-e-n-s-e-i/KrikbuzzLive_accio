// Starts the real app on a free port with a fresh in-memory Postgres,
// so tests talk to it over HTTP exactly like a browser would.
import { createAi } from '../src/ai/client.js';
import { createApp } from '../src/app.js';
import { connectPglite } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { seededRandom } from '../src/lib/seeded-random.js';
import { setUpMatches } from '../src/match/setup.js';

export { seededRandom };

export const JWT_SECRET = 'test-secret-that-is-long-enough-to-use';

// `ai` stands in for Gemini. Without one, the AI is switched off.
// To test two servers, give the second one the `db` of the first, and both a `relay`.
export async function startTestServer({
  heartbeatMs, sendAlert, ai = createAi({ models: [] }), db: sharedDb, relay, intervalMs,
} = {}) {
  const db = sharedDb ?? await connectPglite();
  if (!sharedDb) await runMigrations(db);
  // Not started, so balls are bowled only when a test asks for one.
  const matches = await setUpMatches({
    db, ai, relay, intervalMs, random: seededRandom(7), heartbeatMs, sendAlert, siteUrl: 'https://krikbuzz.example',
  });
  const { runner, hub, features } = matches;
  const app = createApp({ db, config: { jwtSecret: JWT_SECRET }, features, ai, relay });
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  hub.attach(server);
  const baseUrl = `http://localhost:${server.address().port}`;

  async function request(method, path, { body, token } = {}) {
    const response = await fetch(baseUrl + path, {
      method,
      headers: {
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: response.status, headers: response.headers, body: await response.json() };
  }

  return {
    db,
    runner,
    hub,
    ...features.get('demo'), // game, computer, ask, summaries, library
    wsUrl: baseUrl.replace('http', 'ws'),
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { body, ...options }),
    delete: (path, options) => request('DELETE', path, options),
    async stop() {
      await matches.stop();
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      if (!sharedDb) await db.close();
    },
  };
}
