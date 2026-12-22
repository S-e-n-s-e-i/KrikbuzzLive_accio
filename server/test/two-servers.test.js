// Two copies of the server, one database, and a stand-in for Redis that can be
// cut. The same thing is tested with a real Redis in .github/workflows/test.yml.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { createRelay } from '../src/realtime/relay.js';
import { connectFan } from './fake-fan.js';
import { startTestServer } from './helpers.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const INTERVAL_MS = 200;

const wire = { isCut: false, relays: [] };
function joinWire() {
  const relay = createRelay((text) => {
    if (wire.isCut) return;
    for (const other of wire.relays) setImmediate(() => other.receive(text));
  });
  wire.relays.push(relay);
  return relay;
}

let a;
let b;
let token;
before(async () => {
  a = await startTestServer({ relay: joinWire(), intervalMs: INTERVAL_MS });
  b = await startTestServer({ relay: joinWire(), intervalMs: INTERVAL_MS, db: a.db });
  const { body } = await a.post('/api/auth/signup', { email: 'two@example.com', name: 'Two', password: 'password123' });
  token = body.token;
});
after(async () => {
  await b.stop();
  await a.stop();
});

function listen(server) {
  const fan = connectFan(server.wsUrl);
  fan.messages = [];
  fan.socket.on('message', (data) => fan.messages.push(JSON.parse(data)));
  return fan;
}

test('a ball bowled by one server reaches fans of the other', async () => {
  const fan = listen(b);
  await fan.opened;
  const { seq } = await a.runner.bowl();
  await fan.waitForSeq(seq);
  assert.deepEqual(b.runner.getState(), a.runner.getState());
  fan.socket.close();
});

test('if a message is lost, the next ball brings back the missing ones, in order', async () => {
  const fan = listen(b);
  await fan.opened;
  const first = a.runner.getLastSeq() + 1;
  wire.isCut = true;
  await a.runner.bowl();
  await a.runner.bowl();
  await wait(30);
  assert.deepEqual(fan.seqs(), []);
  wire.isCut = false;
  await a.runner.bowl();
  await fan.waitForSeq(first + 2);
  assert.deepEqual(fan.seqs(), [first, first + 1, first + 2]);
  fan.socket.close();
});

test('a fan who arrives a ball ahead of this server does not get that ball twice', async () => {
  wire.isCut = true;
  const { seq } = await a.runner.bowl();
  const fan = connectFan(b.wsUrl, { since: seq }); // had it from server A
  await fan.opened;
  wire.isCut = false;
  await a.runner.bowl();
  await fan.waitForSeq(seq + 1);
  assert.deepEqual(fan.seqs(), [seq + 1]);
  fan.socket.close();
});

test('chat, and its limit, work across both servers', async () => {
  const fan = listen(b);
  await fan.opened;
  const statuses = [];
  for (let i = 0; i < 6; i += 1) {
    const server = i % 2 ? b : a;
    statuses.push((await server.post('/api/matches/demo/chat', { text: `hello ${i}` }, { token })).status);
    await wait(10);
  }
  assert.deepEqual(statuses, [201, 201, 201, 201, 201, 429]);
  const texts = fan.messages.filter(({ type }) => type === 'chat').map(({ message }) => message.text);
  assert.deepEqual(texts, ['hello 0', 'hello 1', 'hello 2', 'hello 3', 'hello 4'], 'each once');
  fan.socket.close();
});

test('a better commentary line is also there for fans who return to the other server', async () => {
  const { seq } = await a.runner.bowl();
  await wait(20);
  await a.runner.setCommentary(seq, 'What a ball!');
  wire.relays[0].publish('demo/message', { type: 'commentary', seq, text: 'What a ball!' });
  await wait(20);
  assert.equal(b.runner.getBallsSince(seq - 1)[0].commentary, 'What a ball!');
});

test('both servers give the same forecast', async () => {
  await a.post('/api/matches/demo/simulate', { outcome: 'wicket' });
  await a.runner.bowl('wicket');
  await wait(20);
  await Promise.all([a.computer.whenIdle(), b.computer.whenIdle()]);
  assert.deepEqual(b.computer.getForecast(), a.computer.getForecast());
});

test('one server bowls at the normal pace, and the other takes over if it stops', async () => {
  const fan = listen(b);
  await fan.opened;
  const bowledBy = [];
  a.runner.events.on('ball', (ball, { bowledHere }) => bowledHere && bowledBy.push('a'));
  b.runner.events.on('ball', (ball, { bowledHere }) => bowledHere && bowledBy.push('b'));

  a.runner.start();
  await wait(INTERVAL_MS / 2); // out of step on purpose
  b.runner.start();
  await wait(INTERVAL_MS * 10);
  const count = bowledBy.length;
  assert.ok(count >= 6 && count <= 13, `${count} balls in the time for about 11`);
  assert.equal(new Set(bowledBy.slice(3)).size, 1, `only one bowls: ${bowledBy}`);

  const [bowler, standby] = bowledBy.at(-1) === 'a' ? [a, b] : [b, a];
  await bowler.runner.stop();
  const lastSeq = standby.runner.getLastSeq();
  await wait(400 + INTERVAL_MS * 4);
  assert.ok(standby.runner.getLastSeq() >= lastSeq + 2, 'the match goes on');
  await standby.runner.stop();

  const seqs = fan.seqs();
  assert.deepEqual(seqs, seqs.map((_, index) => seqs[0] + index), 'no gap, no repeat');
  fan.socket.close();
});
