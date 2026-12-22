// Starts the real app on a free port with a fresh in-memory Postgres,
// so tests talk to it over HTTP exactly like a browser would.
import { createAi } from '../src/ai/client.js';
import { createApp } from '../src/app.js';
import { connectPglite } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { setUpMatches } from '../src/match/setup.js';

export const JWT_SECRET = 'test-secret-that-is-long-enough-to-use';

// `ai` stands in for Gemini. Without one, the AI is switched off.
export async function startTestServer({ heartbeatMs, sendAlert, ai = createAi({ models: [] }) } = {}) {
  const db = await connectPglite();
  await runMigrations(db);
  // Not started, so balls are bowled only when a test asks for one.
  const matches = await setUpMatches({ db, ai, random: seededRandom(7), heartbeatMs, sendAlert, siteUrl: 'https://krikbuzz.example' });
  const { runner, hub, features } = matches;
  const app = createApp({ db, config: { jwtSecret: JWT_SECRET }, features, ai });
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
      await db.close();
    },
  };
}

// Random-looking numbers that are the same on every run for the same seed,
// so a failing test fails again when you run it again. (Algorithm: mulberry32)
export function seededRandom(seed) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
