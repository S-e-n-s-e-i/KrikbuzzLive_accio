import assert from 'node:assert/strict';
import { createECDH, randomBytes } from 'node:crypto';
import { after, before, beforeEach, test } from 'node:test';
import * as webPush from 'web-push';
import { isRealSubscription } from '../src/alerts/alerts.js';
import { startTestServer } from './helpers.js';

// Stands in for the browsers' notification services.
let sent = [];
let failWith = null;
async function sendAlert(subscription, text, options) {
  // Runs the real encryption and signing, but sends nothing.
  webPush.generateRequestDetails(subscription, text, options);
  if (failWith) throw Object.assign(new Error('failed'), { statusCode: failWith });
  sent.push({ to: subscription.endpoint, ...JSON.parse(text) });
}

// What a real browser would hand over.
function newSubscription(name) {
  const ecdh = createECDH('prime256v1');
  ecdh.generateKeys();
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
    keys: { p256dh: ecdh.getPublicKey('base64url'), auth: randomBytes(16).toString('base64url') },
  };
}

let api;
before(async () => { api = await startTestServer({ sendAlert }); });
after(() => api.stop());
beforeEach(() => { sent = []; failWith = null; });

const path = '/api/matches/demo/wicket-alerts';
const turnOn = (subscription) => api.post(path, { subscription });
const bowl = async (outcome) => {
  const ball = await api.runner.bowl(outcome);
  await api.alerts.whenIdle();
  return ball;
};

test('a wicket is sent to fans who asked, with the facts, and nothing else is', async () => {
  const phone = newSubscription('phone');
  assert.equal((await turnOn(phone)).status, 201);
  await bowl('4');
  assert.equal(sent.length, 0);

  const ball = await bowl('wicket');
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, phone.endpoint);
  assert.match(sent[0].title, /^Wicket! \w+ .+ \d+ \(\d+\)$/);
  assert.ok(sent[0].body.includes(`${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs`));

  await api.post(path, { subscription: phone }); // asking twice is not two alerts
  await bowl('wicket');
  assert.equal(sent.length, 2);
  await fetchDelete(phone.endpoint);
  await bowl('wicket');
  assert.equal(sent.length, 2, 'turned off');
});
const fetchDelete = (endpoint) => api.delete(path, { body: { endpoint } });

test('a browser that is gone is forgotten, one with a passing problem is not', async () => {
  await turnOn(newSubscription('gone'));
  failWith = 503;
  await bowl('wicket');
  failWith = 410;
  await bowl('wicket');
  failWith = null;
  await bowl('wicket');
  assert.equal(sent.length, 0);
  await turnOn(newSubscription('busy'));
  failWith = 503;
  await bowl('wicket');
  failWith = null;
  await bowl('wicket');
  assert.equal(sent.length, 1);
});

test('alerts end with the match, after one last message', async () => {
  await turnOn(newSubscription('fan'));
  let ball;
  do ball = await bowl(); while (!ball.score.result);
  assert.equal(sent.at(-1).title, ball.score.result);
  sent = [];
  await bowl('wicket');
  await bowl('wicket');
  assert.equal(sent.length, 0);
});

test('only real notification services are accepted', async () => {
  const { keys } = newSubscription('x');
  for (const endpoint of [
    'http://fcm.googleapis.com/x', 'https://localhost/x', 'https://169.254.169.254/latest', 'https://evil.com/fcm.googleapis.com',
    'https://fcm.googleapis.com.evil.com/x', 'https://fcm.googleapis.com:8080/x', 'https://evilpush.apple.com.co/x', 'not a url', 5,
  ]) assert.equal(isRealSubscription({ endpoint, keys }), false, String(endpoint));
  for (const endpoint of [
    'https://fcm.googleapis.com/fcm/send/abc', 'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc', 'https://db5p.notify.windows.com/w/?token=abc',
  ]) assert.equal(isRealSubscription({ endpoint, keys }), true, endpoint);
  assert.equal((await api.post(path, { subscription: { endpoint: 'https://evil.com', keys } })).status, 400);
  assert.equal((await api.post(path, {})).status, 400);
});

test('the key stays the same after a restart, or every subscription would break', async () => {
  const { body } = await api.get(`${path}/key`);
  assert.ok(body.key.length > 80);
  const { rows } = await api.db.query("SELECT value FROM server_keys WHERE name = 'push'");
  assert.equal(rows[0].value.publicKey, body.key);
});
