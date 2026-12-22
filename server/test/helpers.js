// Starts the real app on a free port with a fresh in-memory Postgres,
// so tests talk to it over HTTP exactly like a browser would.
import { createApp } from '../src/app.js';
import { connectPglite } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';
import { demoMatch } from '../src/match/demo-match.js';
import { createMatchRunner } from '../src/match/runner.js';
import { createHub } from '../src/realtime/hub.js';

export const JWT_SECRET = 'test-secret-that-is-long-enough-to-use';

export async function startTestServer({ heartbeatMs } = {}) {
  const db = await connectPglite();
  await runMigrations(db);
  // Not started, so balls are bowled only when a test asks for one.
  const runner = await createMatchRunner({ db, match: demoMatch, random: seededRandom(7) });
  const runners = new Map([[demoMatch.id, runner]]);
  const app = createApp({ db, config: { jwtSecret: JWT_SECRET }, runners });
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  const hub = createHub({ runners, heartbeatMs });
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
    wsUrl: baseUrl.replace('http', 'ws'),
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { body, ...options }),
    async stop() {
      hub.close();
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
