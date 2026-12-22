import assert from 'node:assert/strict';
import { beforeEach, afterEach, mock, test } from 'node:test';
import { demoMatch } from '../../server/src/match/demo-match.js';
import { simulateBall } from '../../server/src/match/simulator.js';
import { seededRandom } from '../../server/test/helpers.js';
import { applyBall, newMatchState, prepareForNextBall, scoreOf } from '../../shared/rules.js';
import { createMatchFeed } from '../src/match/match-feed.js';

// 300 balls bowled in advance, plus the correct score after each one.
const balls = [];
{
  const random = seededRandom(5);
  let state = newMatchState(demoMatch, 1);
  for (let seq = 1; seq <= 300; seq += 1) {
    state = prepareForNextBall(state, demoMatch);
    const ball = simulateBall({ state, match: demoMatch, random });
    applyBall(state, ball);
    balls.push({ type: 'ball', seq, ...ball, runs: ball.runsBat + ball.extras, score: scoreOf(state) });
  }
}

let sockets;
let view;
let saved; // how many balls the pretend server has
let hidden;
let feed;

function startFeed(options) {
  feed = createMatchFeed({
    matchId: 'demo',
    onChange: (snapshot) => { view = snapshot; },
    callApi: async (path) =>
      (path.includes('balls') ? { balls: balls.slice(0, saved) } : { match: demoMatch }),
    openSocket(since) {
      const socket = { since, close() { this.onclose?.(); } };
      sockets.push(socket);
      return socket;
    },
    isHidden: () => hidden,
    ...options,
  });
  return feed.start();
}
const send = (from, to) => {
  for (const ball of balls.slice(from - 1, to)) {
    sockets.at(-1).onmessage({ data: JSON.stringify(ball) });
  }
};
// The fake clock moves in small steps, so a timer started by another timer also
// runs at the right moment.
const advance = (ms) => {
  for (let passed = 0; passed < ms; passed += 50) mock.timers.tick(50);
};
const shownSeqs = () => view.balls.map((ball) => ball.seq);

beforeEach(() => {
  mock.timers.enable({ apis: ['setTimeout'] });
  sockets = [];
  saved = 10;
  hidden = false;
});
afterEach(() => {
  feed.stop();
  mock.timers.reset();
});

test('loads the match, then asks for balls after the last one it has', async () => {
  await startFeed();
  assert.equal(view.phase, 'ready');
  assert.equal(sockets[0].since, 10);
  assert.deepEqual(scoreOf(view.state), balls[9].score);
});

test('a live ball shows at once, and the browser agrees with the server’s score', async () => {
  await startFeed();
  for (let seq = 11; seq <= 200; seq += 1) {
    send(seq, seq);
    mock.timers.tick(50);
    assert.equal(view.latestBall.seq, seq);
    assert.deepEqual(scoreOf(view.state), balls[seq - 1].score);
  }
  assert.equal(view.catchUp, null);
});

test('after losing signal it returns with its last seq and replays what it missed', async () => {
  await startFeed();
  sockets[0].close();
  assert.equal(view.connection, 'reconnecting');
  mock.timers.tick(1000);
  assert.equal(sockets[1].since, 10);
  sockets[1].onopen();
  send(11, 24);
  mock.timers.tick(50);
  assert.deepEqual(view.catchUp, { total: 14, remaining: 13 });

  advance(8000);
  assert.equal(view.catchUp, null);
  assert.deepEqual(shownSeqs(), balls.slice(0, 24).map((ball) => ball.seq));
  const missed = balls.slice(10, 24);
  assert.deepEqual(view.recap, {
    balls: 14,
    runs: missed.reduce((sum, ball) => sum + ball.runs, 0),
    wickets: missed.filter((ball) => ball.wicket).length,
  });
});

test('skip to live shows everything at once', async () => {
  await startFeed();
  send(11, 40);
  mock.timers.tick(50);
  feed.skipToLive();
  assert.equal(view.latestBall.seq, 40);
  assert.equal(view.recap.balls, 30);
});

test('a hidden tab saves its balls for when the fan looks again', async () => {
  await startFeed();
  hidden = true;
  for (let seq = 11; seq <= 20; seq += 1) {
    send(seq, seq);
    mock.timers.tick(2500);
  }
  assert.equal(view.latestBall.seq, 10);
  hidden = false;
  feed.resume();
  mock.timers.tick(50);
  assert.equal(view.catchUp.total, 10);
});

test('repeated balls are ignored, and a jump in seq starts afresh', async () => {
  await startFeed();
  send(9, 11);
  mock.timers.tick(50);
  assert.equal(view.latestBall.seq, 11);

  saved = 60;
  send(60, 60);
  await new Promise((resolve) => { setImmediate(resolve); });
  assert.equal(view.latestBall.seq, 60);
  assert.deepEqual(scoreOf(view.state), balls[59].score);
});

test('a silent connection is replaced, waiting longer after each failure', async () => {
  await startFeed();
  sockets[0].onopen();
  mock.timers.tick(10_000);
  assert.equal(view.connection, 'reconnecting');
  mock.timers.tick(500);
  assert.equal(sockets.length, 2);
  sockets[1].close();
  mock.timers.tick(499);
  assert.equal(sockets.length, 2, 'the second wait is at least half a second');
  mock.timers.tick(501);
  assert.equal(sockets.length, 3);
});

test('a failed first load can be retried', async () => {
  let works = false;
  await startFeed({
    callApi: async (path) => {
      if (!works) throw new Error('Can’t reach the server.');
      return path.includes('balls') ? { balls: [] } : { match: demoMatch };
    },
  });
  assert.equal(view.phase, 'failed');
  works = true;
  await feed.retry();
  assert.equal(view.phase, 'ready');
  assert.equal(view.latestBall, null);
});

test('a better line replaces the first one, on screen or still waiting', async () => {
  await startFeed();
  send(11, 12);
  mock.timers.tick(50);
  for (const seq of [11, 12]) {
    sockets[0].onmessage({ data: JSON.stringify({ type: 'commentary', seq, text: `Line ${seq}` }) });
  }
  advance(400);
  assert.deepEqual(view.balls.slice(-2).map((ball) => ball.commentary), ['Line 11', 'Line 12']);
});

test('messages that are not balls are passed on', async () => {
  const others = [];
  await startFeed({ onOtherMessage: (message) => others.push(message) });
  sockets[0].onmessage({ data: '{"type":"leaderboard","round":1}' });
  assert.deepEqual(others, [{ type: 'leaderboard', round: 1 }]);
});

test('without a connection the saved match opens, and catches up when it returns', async () => {
  let copy = null;
  let isDown = false;
  const options = {
    savedCopy: { read: () => copy, write: (value) => { copy = structuredClone(value); } },
    callApi: async (path) => {
      if (isDown) throw new Error('down');
      return path.includes('balls') ? { balls: balls.slice(0, saved) } : { match: demoMatch };
    },
  };
  await startFeed(options);
  send(11, 20);
  advance(8000);
  feed.saveCopy();
  feed.stop();

  isDown = true;
  await startFeed(options);
  assert.equal(view.phase, 'ready');
  assert.ok(view.savedAt);
  assert.deepEqual(scoreOf(view.state), balls[19].score);
  advance(1000); // it keeps trying by itself
  assert.equal(sockets.at(-1).since, 20);
  sockets.at(-1).onopen();
  assert.equal(view.savedAt, null);
  send(21, 26);
  advance(8000);
  assert.equal(view.recap.balls, 6);
  assert.deepEqual(scoreOf(view.state), balls[25].score);
});

test('a slow server shows the saved match first, then the real one', async () => {
  let answer;
  const wait = new Promise((resolve) => { answer = resolve; });
  const copy = { match: demoMatch, balls: balls.slice(0, 5), savedAt: 1 };
  const started = startFeed({
    savedCopy: { read: () => copy, write() {} },
    callApi: async (path) => {
      await wait;
      return path.includes('balls') ? { balls: balls.slice(0, saved) } : { match: demoMatch };
    },
  });
  assert.equal(view.phase, 'loading');
  mock.timers.tick(4000);
  assert.equal(view.latestBall.seq, 5);
  answer();
  await started;
  assert.equal(view.latestBall.seq, 10);
  assert.equal(view.savedAt, null);
});
