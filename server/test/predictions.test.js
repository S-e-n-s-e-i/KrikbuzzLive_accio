import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import {
  bucketOf, endsOver, isLocked, nextOverOf, pointsFor,
} from '../../shared/predictions.js';
import { applyBall, newMatchState, prepareForNextBall } from '../../shared/rules.js';
import { demoMatch } from '../src/match/demo-match.js';
import { createMatchRunner } from '../src/match/runner.js';
import { simulateBall } from '../src/match/simulator.js';
import { chooseBucket, forecastWinner } from '../src/predictions/forecast.js';
import { createPredictionGame } from '../src/predictions/game.js';
import { savePrediction } from '../src/predictions/store.js';
import { connectFan } from './fake-fan.js';
import { seededRandom, startTestServer } from './helpers.js';

let api;
before(async () => { api = await startTestServer(); });
after(() => api.stop());

let fanCount = 0;
async function newFan(name = 'Fan') {
  fanCount += 1;
  const { body } = await api.post('/api/auth/signup', {
    email: `fan${fanCount}@example.com`, password: 'cover-drive-4', name,
  });
  const token = body.token;
  return {
    id: body.user.id,
    predict: (prediction) => api.post('/api/matches/demo/predictions', prediction, { token }),
    list: async () => (await api.get('/api/matches/demo/predictions', { token })).body,
  };
}
const nextOver = () => nextOverOf(api.runner.getState());
// Bowls until an over ends, and returns that over's balls.
async function finishOver() {
  const balls = [];
  while (balls.length === 0 || !endsOver(balls.at(-1))) {
    const ball = await api.runner.bowl();
    if (ball) balls.push(ball); // nothing comes back if another test's server bowled first
  }
  await api.game.whenIdle();
  return balls;
}
const leaderboard = async (query = '') =>
  (await api.get(`/api/matches/demo/leaderboard${query}`)).body.leaderboard;

test('10 for the right bucket, 3 for the one next to it, 0 for two away', () => {
  assert.deepEqual([0, 5, 6, 10, 11, 36].map(bucketOf), ['0-5', '0-5', '6-10', '6-10', '11+', '11+']);
  assert.equal(pointsFor('0-5', '0-5'), 10);
  assert.equal(pointsFor('0-5', '6-10'), 3);
  assert.equal(pointsFor('0-5', '11+'), 0);
  assert.equal(pointsFor('11+', '6-10'), 3);
});

test('a prediction needs a login and sensible values', async () => {
  const fan = await newFan();
  const good = { innings: 1, over: 5, bucket: '6-10' };
  assert.equal((await api.post('/api/matches/demo/predictions', good)).status, 401);
  for (const change of [
    { bucket: '7' }, { bucket: undefined }, { over: -1 }, { over: 20 }, { over: 1.5 },
    { over: '5' }, { innings: 3 }, { innings: undefined },
  ]) {
    assert.equal((await fan.predict({ ...good, ...change })).status, 400, JSON.stringify(change));
  }
});

test('one prediction per over, even when many are sent at the same instant', async () => {
  const fan = await newFan();
  const { innings, over } = nextOver();
  const results = await Promise.all(
    ['0-5', '6-10', '11+', '0-5', '6-10'].map((bucket) => fan.predict({ innings, over, bucket })),
  );
  assert.deepEqual(results.map((result) => result.status).sort(), [201, 409, 409, 409, 409]);
  assert.equal((await fan.list()).predictions.length, 1);
});

test('an over locks with its first ball', async () => {
  const fan = await newFan();
  await finishOver();
  const { innings, over } = nextOver();
  await api.runner.bowl(); // that over has now started
  const late = await fan.predict({ innings, over, bucket: '6-10' });
  assert.equal(late.status, 409);
  assert.match(late.body.error, /already started/);
  if (over > 0) assert.equal((await fan.predict({ innings, over: over - 1, bucket: '6-10' })).status, 409);
  assert.equal((await fan.predict({ innings, over: over + 1, bucket: '6-10' })).status, 201);
});

test('the database refuses a late prediction even if the first check was passed', async () => {
  const fan = await newFan();
  await finishOver();
  const target = nextOver();
  await api.runner.bowl();
  const outcome = await savePrediction(api.db, {
    userId: fan.id, matchId: 'demo', ...target, bucket: '6-10',
  });
  assert.equal(outcome, 'locked');
});

test('points are given when the over ends, and the leaderboard goes to every fan live', async () => {
  const fans = [await newFan('Low'), await newFan('Middle'), await newFan('High')];
  const watcher = connectFan(api.wsUrl);
  await watcher.opened;
  const messages = [];
  watcher.socket.on('message', (data) => messages.push(JSON.parse(data)));

  await finishOver();
  const { innings, over } = nextOver();
  const picks = ['0-5', '6-10', '11+'];
  await Promise.all(fans.map((fan, index) => fan.predict({ innings, over, bucket: picks[index] })));
  assert.ok((await fans[0].list()).predictions.every((prediction) => prediction.points === null));

  const balls = await finishOver();
  const runs = balls.reduce((sum, ball) => sum + ball.runs, 0);
  const table = await leaderboard();
  for (const [index, fan] of fans.entries()) {
    const expected = pointsFor(picks[index], bucketOf(runs));
    assert.equal(table.find((row) => row.userId === fan.id).points, expected);
    const [mine] = (await fan.list()).predictions;
    assert.equal(mine.points, expected);
    assert.equal(mine.actualRuns, runs);
  }
  assert.deepEqual(table.map((row) => row.points), table.map((row) => row.points).sort((a, b) => b - a));

  await new Promise((resolve) => { setTimeout(resolve, 50); });
  const live = messages.filter((message) => message.type === 'leaderboard').at(-1);
  assert.deepEqual(live.leaderboard, await leaderboard('?scope=match'));
  assert.ok(!JSON.stringify(live).includes('@'), 'emails are never sent to other fans');
  watcher.socket.close();
});

test('settling twice, as two servers would, never doubles the points', async () => {
  const fan = await newFan();
  const { innings, over } = nextOver();
  await fan.predict({ innings, over, bucket: '6-10' });
  const other = await createMatchRunner({ db: api.db, match: demoMatch });
  const otherGame = createPredictionGame({ db: api.db, runner: other, broadcast() {} });
  await finishOver();
  const before = await leaderboard();
  await other.bowl(); // catches up with the first server's balls, and settles too
  await otherGame.whenIdle();
  await otherGame.catchUp();
  assert.deepEqual(await leaderboard(), before);
});

test('points missed because of a crash are given at the next start', async () => {
  const fan = await newFan();
  const { innings, over } = nextOver();
  await fan.predict({ innings, over, bucket: '6-10' });
  // Bowl the over on a server that crashes before giving points.
  const crashing = await createMatchRunner({ db: api.db, match: demoMatch });
  let ball;
  do ball = await crashing.bowl(); while (!(ball && endsOver(ball) && ball.over === over));

  const restarted = await createMatchRunner({ db: api.db, match: demoMatch });
  await createPredictionGame({ db: api.db, runner: restarted, broadcast() {} }).catchUp();
  assert.notEqual((await fan.list()).predictions[0].points, null);
});

test('the computer plays by the same rules and its choice stays secret until you choose', async () => {
  await finishOver();
  await api.runner.bowl();
  await api.computer.whenIdle();
  const fan = await newFan();
  const { innings, over } = nextOver();
  const computerFor = async () => (await fan.list()).computer.find(
    (prediction) => prediction.innings === innings && prediction.over === over,
  );
  assert.equal(await computerFor(), undefined);
  await fan.predict({ innings, over, bucket: '0-5' });
  assert.ok((await computerFor()).bucket);

  assert.ok((await leaderboard('?scope=match')).some((row) => row.isComputer));
  assert.ok(!(await leaderboard()).some((row) => row.isComputer), 'not in the all-time table');
  const login = await api.post('/api/auth/login', { email: 'computer@krikbuzz.invalid', password: '!' });
  assert.equal(login.status, 401);
});

test('an over that is never bowled earns nothing and does not get stuck', async () => {
  const fan = await newFan();
  while (api.runner.getState().innings.length !== 1) await api.runner.bowl();
  await fan.predict({ innings: 1, over: 19, bucket: '6-10' });
  while (api.runner.getState().innings.length === 1) await api.runner.bowl('wicket');
  await finishOver();
  const [prediction] = (await fan.list()).predictions;
  assert.equal(prediction.settled, true);
  assert.equal(prediction.points, null);
});

test('next over and locking follow the match through innings and results', () => {
  let state = newMatchState(demoMatch, 1);
  const random = seededRandom(2);
  assert.deepEqual(nextOverOf(state), { round: 1, innings: 1, over: 0 });
  for (let i = 0; i < 2000; i += 1) {
    state = prepareForNextBall(state, demoMatch);
    const predicted = nextOverOf(state);
    const ball = simulateBall({ state, match: demoMatch, random });
    applyBall(state, ball);
    if (predicted && ball.over === predicted.over && ball.innings === predicted.innings) {
      assert.equal(ball.round, predicted.round);
      assert.equal(isLocked(state, predicted), true);
    }
    const next = nextOverOf(state);
    if (next) assert.equal(isLocked(state, next), false);
  }
});

test('the forecast adds up, and is certain when the match is', async () => {
  const random = seededRandom(9);
  const start = await forecastWinner({ state: newMatchState(demoMatch, 1), match: demoMatch, random });
  const [first, second] = Object.values(start.wins);
  assert.equal(first + second + start.ties, 200);
  assert.ok(first > 40 && second > 40, 'an even contest at the start');

  // One run needed with all wickets and 20 overs left.
  let state = newMatchState(demoMatch, 1);
  state.innings[0].wickets = 10;
  state = prepareForNextBall(state, demoMatch);
  const sure = await forecastWinner({ state, match: demoMatch, random });
  assert.equal(sure.wins['Deccan Comets'], 200);
  assert.equal(await chooseBucket({ state: newMatchState(demoMatch, 1), match: demoMatch, random }), '6-10');
});
