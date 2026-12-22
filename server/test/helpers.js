// Starts the real app on a free port with a fresh in-memory Postgres,
// so tests talk to it over HTTP exactly like a browser would.
import { createApp } from '../src/app.js';
import { connectPglite } from '../src/db/index.js';
import { runMigrations } from '../src/db/migrate.js';

export const JWT_SECRET = 'test-secret-that-is-long-enough-to-use';

export async function startTestServer() {
  const db = await connectPglite();
  await runMigrations(db);
  const app = createApp({ db, config: { jwtSecret: JWT_SECRET } });
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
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
    get: (path, options) => request('GET', path, options),
    post: (path, body, options) => request('POST', path, { body, ...options }),
    async stop() {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
      await db.close();
    },
  };
}
