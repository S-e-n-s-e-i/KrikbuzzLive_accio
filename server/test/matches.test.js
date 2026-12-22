import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { ensureAdmin } from '../src/auth/users.js';
import { demoMatch } from '../src/match/demo-match.js';
import { createMatchRunner } from '../src/match/runner.js';
import { seededRandom, startTestServer } from './helpers.js';

let api;
let adminToken;
let fanToken;

before(async () => {
  api = await startTestServer();
  const admin = { email: 'boss@example.com', password: 'a-long-admin-password' };
  await ensureAdmin(api.db, admin);
  adminToken = (await api.post('/api/auth/login', admin)).body.token;
  fanToken = (await api.post('/api/auth/signup', {
    email: 'fan@example.com', password: 'cover-drive-4', name: 'Fan',
  })).body.token;
});
after(() => api.stop());

const simulate = (body, token = adminToken) => api.post('/api/matches/demo/simulate', body, { token });
const ballsSince = async (since) =>
  (await api.get(`/api/matches/demo/balls?since=${since}`)).body.balls;

test('the demo match is listed', async () => {
  const { status, body } = await api.get('/api/matches');
  assert.equal(status, 200);
  assert.equal(body.matches[0].id, 'demo');
});

test('only an admin can simulate', async () => {
  assert.equal((await simulate({}, null)).status, 401);
  assert.equal((await simulate({}, fanToken)).status, 403);
  assert.equal((await ballsSince(0)).length, 0, 'the refused requests bowled nothing');
  const { status, body } = await simulate(undefined);
  assert.equal(status, 200);
  assert.equal(body.balls.length, 1);
});

test('simulate refuses nonsense and can force an outcome', async () => {
  for (const body of [{ balls: 0 }, { balls: 31 }, { balls: '5' }, { outcome: 'seven' }]) {
    assert.equal((await simulate(body)).status, 400);
  }
  const { body } = await simulate({ outcome: 'wicket' });
  assert.ok(body.balls[0].wicket.player);
});

test('since returns every later ball, in order, with no gaps', async () => {
  await simulate({ balls: 20 });
  const all = await ballsSince(0);
  assert.deepEqual(all.map((ball) => ball.seq), all.map((_, index) => index + 1));
  assert.deepEqual(await ballsSince(10), all.slice(10));
  assert.deepEqual(await ballsSince(all.length), []);
  for (const bad of ['-1', 'abc', '1.5', '99999999999999']) {
    assert.equal((await api.get(`/api/matches/demo/balls?since=${bad}`)).status, 400);
  }
});

test('an unknown match is a 404', async () => {
  for (const path of ['', '/balls', '/scorecard']) {
    assert.equal((await api.get(`/api/matches/nope${path}`)).status, 404);
  }
});

test('the timer and an admin asking at once still give one clean sequence', async () => {
  const lastSeq = api.runner.getLastSeq();
  await Promise.all(Array.from({ length: 10 }, () => api.runner.bowl()));
  const seqs = (await ballsSince(lastSeq)).map((ball) => ball.seq);
  assert.deepEqual(seqs, Array.from({ length: 10 }, (_, index) => lastSeq + 1 + index));
});

test('a restarted server carries on from the same ball', async () => {
  const restarted = await createMatchRunner({ db: api.db, match: demoMatch });
  assert.equal(restarted.getLastSeq(), api.runner.getLastSeq());
  assert.deepEqual(restarted.getState(), api.runner.getState());
});

test('two servers bowling the same match never create a duplicate or a gap', async () => {
  const other = await createMatchRunner({ db: api.db, match: demoMatch, random: seededRandom(3) });
  const firstSeq = api.runner.getLastSeq();
  for (let i = 0; i < 20; i += 1) {
    await Promise.all([api.runner.bowl(), other.bowl()]);
  }
  const balls = await ballsSince(firstSeq);
  assert.ok(balls.length >= 20);
  assert.deepEqual(balls.map((ball) => ball.seq), balls.map((_, index) => firstSeq + 1 + index));

  // The scores must also follow on from each other.
  for (let i = 1; i < balls.length; i += 1) {
    if (balls[i].innings !== balls[i - 1].innings) continue;
    assert.equal(balls[i].score.runs, balls[i - 1].score.runs + balls[i].runs);
  }
  await api.runner.bowl(); // lose or win, this server is in step again afterwards
  assert.equal(api.runner.getLastSeq(), (await ballsSince(0)).at(-1).seq);
});

test('a failed save changes nothing, and the next ball works', async () => {
  let isBroken = false;
  const flakyDb = {
    ...api.db,
    query: (...args) => (isBroken ? Promise.reject(new Error('database is down')) : api.db.query(...args)),
  };
  const runner = await createMatchRunner({ db: flakyDb, match: demoMatch });
  const stateBefore = structuredClone(runner.getState());
  isBroken = true;
  await assert.rejects(runner.bowl());
  assert.deepEqual(runner.getState(), stateBefore);
  isBroken = false;
  assert.equal((await runner.bowl()).seq, runner.getLastSeq());
});

test('looping keeps seq rising and keeps only this round and the last', async () => {
  await api.runner.bowl(); // step past any ball another test's runner bowled
  while (api.runner.getState().round < 4) await api.runner.bowl();
  const balls = await ballsSince(0);
  assert.deepEqual([...new Set(balls.map((ball) => ball.round))], [3, 4]);
  assert.ok(balls[0].seq > 1);
  assert.deepEqual(balls.map((ball) => ball.seq), balls.map((_, index) => balls[0].seq + index));
});

test('the scoreboard agrees with a fresh count of the stored balls', async () => {
  const { body } = await api.get('/api/matches/demo/scorecard');
  const { rows } = await api.db.query(
    `SELECT innings,
            sum(runs_bat + extras)::int AS runs,
            count(wicket)::int AS wickets,
            count(*) FILTER (WHERE extra_type IS NULL OR extra_type IN ('bye', 'leg-bye'))::int AS legal
     FROM balls WHERE round = $1 GROUP BY innings ORDER BY innings`,
    [body.round],
  );
  rows.forEach((row, index) => {
    const innings = body.innings[index];
    assert.equal(innings.runs, row.runs);
    assert.equal(innings.wickets, row.wickets);
    assert.equal(innings.overs, `${Math.floor(row.legal / 6)}.${row.legal % 6}`);
  });
});
