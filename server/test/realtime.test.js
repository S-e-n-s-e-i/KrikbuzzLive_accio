import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { demoMatch } from '../src/match/demo-match.js';
import { createMatchRunner } from '../src/match/runner.js';
import { createHub } from '../src/realtime/hub.js';
import { connectFan } from './fake-fan.js';
import { startTestServer } from './helpers.js';

let api;
before(async () => { api = await startTestServer({ heartbeatMs: 100 }); });
after(() => api.stop());

const range = (from, to) => Array.from({ length: to - from + 1 }, (_, index) => from + index);
const bowl = async (count) => {
  for (let i = 0; i < count; i += 1) await api.runner.bowl();
};

test('50 fans all get every ball, in order, within a second', async () => {
  const fans = range(1, 50).map(() => connectFan(api.wsUrl));
  await Promise.all(fans.map((fan) => fan.opened));
  const first = api.runner.getLastSeq() + 1;

  const sentAt = Date.now();
  await bowl(5);
  await Promise.all(fans.map((fan) => fan.waitForSeq(first + 4)));

  for (const fan of fans) {
    assert.deepEqual(fan.seqs(), range(first, first + 4));
    assert.ok(fan.balls.at(-1).receivedAt - sentAt < 1000);
    fan.socket.close();
  }
});

test('a returning fan gets the missed balls first, then live ones', async () => {
  const fan = connectFan(api.wsUrl);
  await fan.opened;
  await bowl(2);
  const lastSeen = api.runner.getLastSeq();
  await fan.waitForSeq(lastSeen);
  fan.socket.close();
  await fan.closed;

  await bowl(7); // the fan is in a tunnel
  const back = connectFan(api.wsUrl, { since: lastSeen });
  await back.opened;
  await bowl(1);
  await back.waitForSeq(lastSeen + 8);
  assert.deepEqual(back.seqs(), range(lastSeen + 1, lastSeen + 8));
  back.socket.close();
});

test('joining while balls are being bowled leaves no gap and no repeat', async () => {
  const bowling = bowl(100);
  const fans = [];
  for (let i = 0; i < 20; i += 1) {
    fans.push(connectFan(api.wsUrl, { since: 0 }));
    await new Promise((resolve) => { setTimeout(resolve, 4); });
  }
  await bowling;
  const last = api.runner.getLastSeq();
  await Promise.all(fans.map((fan) => fan.waitForSeq(last)));
  for (const fan of fans) {
    assert.deepEqual(fan.seqs(), range(1, last));
    fan.socket.close();
  }
});

test('a replayed ball is identical to the live one, and to the API', async () => {
  const live = connectFan(api.wsUrl);
  await live.opened;
  const since = api.runner.getLastSeq();
  await bowl(3);
  await live.waitForSeq(since + 3);
  const replayed = connectFan(api.wsUrl, { since });
  await replayed.waitForSeq(since + 3);
  const { body } = await api.get(`/api/matches/demo/balls?since=${since}`);

  const withoutTime = (fan) => fan.balls.map(({ receivedAt, ...ball }) => ball);
  assert.deepEqual(withoutTime(replayed), withoutTime(live));
  assert.deepEqual(body.balls, withoutTime(live));
  live.socket.close();
  replayed.socket.close();
});

test('bad connection requests are refused', async () => {
  const outcome = (options) =>
    connectFan(api.wsUrl, options).opened.then(() => 'accepted', (error) => error.message);
  assert.match(await outcome({ matchId: 'nope' }), /404/);
  assert.match(await outcome({ since: '-1' }), /400/);
  assert.match(await outcome({ since: 'abc' }), /400/);
});

test('a fan whose phone went silent is dropped, others are not', async () => {
  const silent = connectFan(api.wsUrl, { options: { autoPong: false } });
  const healthy = connectFan(api.wsUrl);
  await Promise.all([silent.opened, healthy.opened]);
  await silent.closed; // would hang here if the server never noticed
  assert.equal(healthy.socket.readyState, healthy.socket.OPEN);
  healthy.socket.close();
});

test('a fan who cannot keep up is dropped instead of filling our memory', async () => {
  const slow = connectFan(api.wsUrl);
  await slow.opened;
  slow.socket.pause(); // stops reading, like a phone on a very bad network
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  const before = api.hub.countFans('demo');
  const big = { type: 'test', text: 'x'.repeat(200_000) };
  for (let i = 0; i < 200 && api.hub.countFans('demo') === before; i += 1) {
    api.hub.broadcast('demo', big);
    await new Promise((resolve) => { setImmediate(resolve); });
  }
  assert.equal(api.hub.countFans('demo'), before - 1);
  slow.socket.terminate();
});

test('fans of a second server also get balls the first one bowled', async () => {
  const other = await createMatchRunner({ db: api.db, match: demoMatch });
  const otherHub = createHub({ runners: new Map([['demo', other]]) });
  const heard = [];
  other.events.on('ball', (ball) => heard.push(ball.seq));
  const since = api.runner.getLastSeq();

  await bowl(3); // only the first server bowls these
  await other.bowl(); // loses the race for the next seq, so it catches up
  assert.deepEqual(heard, range(since + 1, since + 3));
  otherHub.close();
});
