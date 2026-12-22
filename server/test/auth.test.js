import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import jwt from 'jsonwebtoken';
import { createAuthMiddleware } from '../src/auth/middleware.js';
import { ensureAdmin } from '../src/auth/users.js';
import { runMigrations } from '../src/db/migrate.js';
import { JWT_SECRET, startTestServer } from './helpers.js';

let api;
before(async () => { api = await startTestServer(); });
after(() => api.stop());

const fan = { email: 'asha@example.com', password: 'cover-drive-4', name: 'Asha' };

test('health check answers with the exact contract', async () => {
  const { status, body } = await api.get('/api/health');
  assert.equal(status, 200);
  assert.deepEqual(body, { status: 'ok' });
});

test('sign up returns a working token and a fan', async () => {
  const { status, body } = await api.post('/api/auth/signup', fan);
  assert.equal(status, 201);
  assert.equal(body.user.email, fan.email);
  assert.equal(body.user.role, 'fan');

  const me = await api.get('/api/auth/me', { token: body.token });
  assert.deepEqual(me.body.user, body.user);
});

test('log in works, whatever the letter case of the email', async () => {
  const { status, body } = await api.post('/api/auth/login', { ...fan, email: 'ASHA@Example.com' });
  assert.equal(status, 200);
  assert.ok(body.token);
  assert.deepEqual(Object.keys(body.user).sort(), ['email', 'id', 'name', 'role']);
});

test('the password is stored only as a hash', async () => {
  const { rows } = await api.db.query('SELECT * FROM users WHERE email = $1', [fan.email]);
  assert.ok(!JSON.stringify(rows).includes(fan.password));
  assert.match(rows[0].password_hash, /^\$2b\$10\$/);
});

test('the same email cannot sign up twice, even at the same instant', async () => {
  const twin = { ...fan, email: 'twin@example.com' };
  const results = await Promise.all([1, 2, 3].map(() => api.post('/api/auth/signup', twin)));
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409, 409]);
});

test('asking for the admin role at sign up is ignored', async () => {
  const { body } = await api.post('/api/auth/signup', {
    ...fan, email: 'sneaky@example.com', role: 'admin',
  });
  assert.equal(body.user.role, 'fan');
});

test('bad input is refused with 400', async () => {
  const badBodies = [
    undefined,
    '{not json',
    {},
    { ...fan, email: 'not-an-email' },
    { ...fan, email: { $ne: null } },
    { ...fan, password: 'short' },
    { ...fan, password: 'x'.repeat(73) },
    { ...fan, name: '   ' },
  ];
  for (const body of badBodies) {
    const { status } = await api.post('/api/auth/signup', body);
    assert.equal(status, 400, `should refuse ${JSON.stringify(body)}`);
  }
});

test('a hidden null character in the input does not crash the request', async () => {
  const { status, body } = await api.post('/api/auth/signup', {
    ...fan, email: 'null@example.com', name: 'As\0ha',
  });
  assert.equal(status, 201);
  assert.equal(body.user.name, 'Asha');
});

test('a wrong password and an unknown email get the same answer', async () => {
  const wrong = await api.post('/api/auth/login', { ...fan, password: 'wrong-password' });
  const unknown = await api.post('/api/auth/login', { ...fan, email: 'nobody@example.com' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(wrong.body, unknown.body);
});

test('missing, forged, unsigned and expired tokens are refused', async () => {
  const { rows } = await api.db.query('SELECT id FROM users WHERE email = $1', [fan.email]);
  const subject = rows[0].id;
  const badTokens = [
    undefined,
    'garbage',
    jwt.sign({}, 'some-other-secret', { subject }),
    jwt.sign({}, null, { subject, algorithm: 'none' }),
    jwt.sign({}, JWT_SECRET, { subject, expiresIn: -1 }),
  ];
  for (const token of badTokens) {
    const { status } = await api.get('/api/auth/me', { token });
    assert.equal(status, 401);
  }
});

test('only an admin passes requireAdmin, and losing the role works at once', async () => {
  const admin = { email: 'boss@example.com', password: 'a-long-admin-password' };
  await ensureAdmin(api.db, admin);
  const fanLogin = await api.post('/api/auth/login', fan);
  const adminLogin = await api.post('/api/auth/login', admin);
  assert.equal(adminLogin.body.user.role, 'admin');

  const { requireAdmin } = createAuthMiddleware({ db: api.db, jwtSecret: JWT_SECRET });
  const statusFor = async (token) => {
    const req = { get: () => `Bearer ${token}` };
    try {
      for (const guard of requireAdmin) await guard(req, {}, () => {});
      return 200;
    } catch (error) {
      return error.status;
    }
  };
  assert.equal(await statusFor(fanLogin.body.token), 403);
  assert.equal(await statusFor(adminLogin.body.token), 200);

  await api.db.query("UPDATE users SET role = 'fan' WHERE email = $1", [admin.email]);
  assert.equal(await statusFor(adminLogin.body.token), 403);
});

test('ten wrong passwords lock that login, even when sent all at once', async () => {
  await api.post('/api/auth/signup', { ...fan, email: 'target@example.com' });
  const guess = () => api.post('/api/auth/login', { email: 'target@example.com', password: 'guess-guess' });
  const results = await Promise.all(Array.from({ length: 15 }, guess));
  const count = (status) => results.filter((result) => result.status === status).length;
  assert.equal(count(401), 10);
  assert.equal(count(429), 5);

  const correct = await api.post('/api/auth/login', { ...fan, email: 'target@example.com' });
  assert.equal(correct.status, 429);
  assert.ok(Number(correct.headers.get('retry-after')) > 0);
});

test('unknown API routes answer 404 as JSON', async () => {
  const { status, body } = await api.get('/api/nope');
  assert.equal(status, 404);
  assert.equal(body.error, 'Not found');
});

test('running the migrations again changes nothing', async () => {
  const countMigrations = async () =>
    (await api.db.query('SELECT name FROM schema_migrations')).rows.length;
  const before = await countMigrations();
  await runMigrations(api.db);
  assert.equal(await countMigrations(), before);
});
