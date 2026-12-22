import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { AiRefused, AiUnavailable, createAi, DAILY_CALLS } from '../src/ai/gemini.js';
import { ensureAdmin } from '../src/auth/users.js';
import { createModerator } from '../src/chat/moderator.js';
import { isClearlyAbusive } from '../src/chat/word-filter.js';
import { connectFan } from './fake-fan.js';
import { startTestServer } from './helpers.js';

// Stands in for Gemini: blocks anything containing "badword".
const calls = [];
let aiMode = 'works';
const fakeAi = {
  isOn: true,
  async askForJson({ input }) {
    calls.push(input.map((message) => message.text));
    await new Promise((resolve) => { setTimeout(resolve, 10); });
    if (aiMode === 'down') throw new AiUnavailable('daily limit');
    if (aiMode === 'refuses' && input.some(({ text }) => text.includes('vile'))) throw new AiRefused('SAFETY');
    return {
      verdicts: input.map(({ id, text }) => ({ id, verdict: text.includes('badword') ? 'hate' : 'allow' })),
    };
  },
};

let api;
before(async () => { api = await startTestServer({ ai: fakeAi }); });
after(() => api.stop());
beforeEach(() => { aiMode = 'works'; calls.length = 0; });

let fanCount = 0;
async function newFan() {
  fanCount += 1;
  const { body } = await api.post('/api/auth/signup', {
    email: `chat${fanCount}@example.com`, password: 'cover-drive-4', name: `Fan ${fanCount}`,
  });
  return {
    ...body,
    say: (text) => api.post('/api/matches/demo/chat', { text }, { token: body.token }),
  };
}
const history = async () => (await api.get('/api/matches/demo/chat')).body.messages;

test('a message reaches every fan at once and is kept for later', async () => {
  const fan = await newFan();
  const watcher = connectFan(api.wsUrl);
  await watcher.opened;
  const heard = new Promise((resolve) => {
    watcher.socket.on('message', (data) => {
      const message = JSON.parse(data);
      if (message.type === 'chat') resolve(message.message);
    });
  });
  const { status, body } = await fan.say('  What a\nshot!  ');
  assert.equal(status, 201);
  assert.equal(body.message.text, 'What a shot!');
  assert.equal(body.message.name, fan.user.name);
  assert.deepEqual(await heard, body.message);
  assert.deepEqual((await history()).at(-1), body.message);
  assert.ok(!JSON.stringify(body.message).includes('@'), 'the email is not shown to others');
  watcher.socket.close();
});

test('five messages in ten seconds are fine, the sixth is refused with 429', async () => {
  const fan = await newFan();
  const results = await Promise.all(
    Array.from({ length: 7 }, (_, index) => fan.say(`Message number ${index}`)),
  );
  const count = (status) => results.filter((result) => result.status === status).length;
  assert.equal(count(201), 5);
  assert.equal(count(429), 2);
  const refused = results.find((result) => result.status === 429);
  const wait = Number(refused.headers.get('retry-after'));
  assert.ok(wait >= 1 && wait <= 10);
  assert.equal((await (await newFan()).say('Hello')).status, 201, 'other fans are not affected');
});

test('abuse is refused with 422 and never stored or sent', async () => {
  const fan = await newFan();
  const before = await history();
  const byFilter = await fan.say('you are an idiot');
  const byAi = await fan.say('a badword only the AI understands');
  assert.equal(byFilter.status, 422);
  assert.equal(byAi.status, 422);
  assert.ok(byAi.body.error.length > 0);
  assert.deepEqual(await history(), before);
  assert.equal(calls.length, 1, 'the obvious one did not use an AI call');
});

test('chat needs a login and real text', async () => {
  const fan = await newFan();
  assert.equal((await api.post('/api/matches/demo/chat', { text: 'hi' })).status, 401);
  for (const text of [undefined, 5, '', '   ', 'x'.repeat(301)]) {
    assert.equal((await fan.say(text)).status, 400);
  }
  assert.equal((await fan.say('x '.repeat(149))).status, 201);
});

test('when the AI is down, chat still works and the word filter still blocks', async () => {
  aiMode = 'down';
  const fan = await newFan();
  assert.equal((await fan.say('Come on Malabar')).status, 201);
  assert.equal((await fan.say('I will kill you')).status, 422);
});

test('only an admin can remove a message, and it disappears for everyone', async () => {
  const fan = await newFan();
  const { body } = await fan.say('Remove me');
  const path = `/api/matches/demo/chat/${body.message.id}`;
  assert.equal((await api.delete(path, { token: fan.token })).status, 403);

  const admin = { email: 'boss@example.com', password: 'a-long-admin-password' };
  await ensureAdmin(api.db, admin);
  const { token } = (await api.post('/api/auth/login', admin)).body;
  assert.equal((await api.delete(path, { token })).status, 200);
  assert.ok(!(await history()).some((message) => message.id === body.message.id));
  assert.equal((await api.delete(path, { token })).status, 404);
  assert.equal((await api.delete('/api/matches/demo/chat/99999999999', { token })).status, 404);
});

test('an abusive name is refused at sign up', async () => {
  const { status } = await api.post('/api/auth/signup', {
    email: 'rude@example.com', password: 'cover-drive-4', name: 'F u c k',
  });
  assert.equal(status, 400);
});

test('the word filter sees through disguises but leaves cricket talk alone', () => {
  for (const text of [
    'FUCK this', 'f u c k', 'f.u.c.k', 'fuuuuuck', 'b1tch', 'You are such a loser', 'u r stupid',
    'I will kill you', 'we will murder your family', 'kys', 'abe chutiye', 'you absolute moron',
  ]) assert.ok(isClearlyAbusive(text), text);
  for (const text of [
    'Kill the chase', 'He killed that ball', 'What a stupid shot', 'Scunthorpe', 'classic', 'assassin',
    'Bastion of spin', 'This suspense is killing me', 'I will watch you bat all day', 'S I X',
    'You are the best', 'Peacock', 'Dickson to bowl', 'Beat them all', 'Did you see that rubbish shot',
  ]) assert.ok(!isClearlyAbusive(text), text);
});

test('messages sent together share AI calls, and repeats cost nothing', async () => {
  const moderate = createModerator({ ai: fakeAi });
  const texts = Array.from({ length: 12 }, (_, index) => `Different words ${index}`);
  await Promise.all(texts.map(moderate));
  assert.equal(calls.length, 2, 'the first goes alone, the other eleven together');
  await Promise.all(texts.map(moderate));
  assert.equal(calls.length, 2);
  assert.equal(await moderate('🔥🔥🔥 100'), 'allow');
  assert.equal(calls.length, 2);
});

test('one message the AI refuses to read does not take others down with it', async () => {
  aiMode = 'refuses';
  const moderate = createModerator({ ai: fakeAi });
  const verdicts = await Promise.all(['first', 'lovely shot', 'something vile', 'well played'].map(moderate));
  assert.deepEqual(verdicts, ['allow', 'allow', 'abuse', 'allow']);
});

test('an answer from the AI that makes no sense is not trusted', async () => {
  for (const verdicts of [[], [{ id: 0, verdict: 'whatever' }], [{ id: 7, verdict: 'hate' }]]) {
    const moderate = createModerator({ ai: { askForJson: async () => ({ verdicts }) } });
    assert.equal(await moderate('hello'), 'allow');
  }
});

// A pretend Google, where each model can be told how to answer.
function createFakeGoogle(answers) {
  const requests = [];
  const clock = { time: Date.parse('2026-12-23T12:00:00Z') };
  const ai = createAi({
    apiKey: 'secret-key',
    models: Object.keys(answers),
    now: () => clock.time,
    fetch: async (url, options) => {
      const model = url.match(/models\/(.+):generateContent$/)[1];
      requests.push({ url, options, model });
      const answer = answers[model];
      if (answer === 'hangs') {
        return new Promise((_, reject) => {
          options.signal.addEventListener('abort', () => reject(options.signal.reason));
        });
      }
      const isOk = typeof answer === 'string';
      const parts = [{ text: 'thinking', thought: true }, { text: answer }];
      return {
        ok: isOk,
        status: isOk ? 200 : answer,
        json: async () => (isOk ? { candidates: [{ content: { parts } }] } : { error: { message: 'busy' } }),
      };
    },
  });
  const ask = (purpose = 'summary', timeoutMs = 1000) =>
    ai.askForJson({ purpose, instructions: 'i', input: [1], schema: {}, timeoutMs });
  return { ai, ask, answers, requests, clock, asked: () => requests.map(({ model }) => model) };
}

test('the AI request is the documented one, with the key kept out of the address', async () => {
  const google = createFakeGoogle({ first: '{"ok":true}' });
  assert.deepEqual(await google.ask(), { ok: true });
  const [{ url, options }] = google.requests;
  assert.ok(!url.includes('secret-key'));
  assert.equal(options.headers['x-goog-api-key'], 'secret-key');
});

test('when one model is busy, slow or talking nonsense, the next one answers', async () => {
  for (const trouble of [503, 429, 'hangs', 'not json']) {
    const google = createFakeGoogle({ first: trouble, second: '{"ok":true}' });
    assert.deepEqual(await google.ask('summary', 60), { ok: true }, String(trouble));
    assert.deepEqual(google.asked(), ['first', 'second']);
    assert.equal(google.ai.getLastModel(), 'second');
    await google.ask();
    assert.deepEqual(google.asked(), ['first', 'second', 'second'], 'the troubled one is left alone');
  }
});

test('a model that recovers is used again, and pauses grow while it does not', async () => {
  const google = createFakeGoogle({ first: 503, second: 503 });
  await assert.rejects(google.ask(), /first: 503 busy \| second: 503 busy/);
  await assert.rejects(google.ask(), /paused/);
  assert.equal(google.requests.length, 2, 'nothing is sent while both are paused');
  google.clock.time += 31_000;
  await assert.rejects(google.ask(), /503/);
  google.clock.time += 31_000;
  await assert.rejects(google.ask(), /paused/, 'the second pause is longer');
  google.clock.time += 31_000;
  google.answers.first = '{"ok":true}';
  assert.deepEqual(await google.ask(), { ok: true });
  assert.equal(google.ai.getLastModel(), 'first');
});

test('each use of the AI has its own daily share', async () => {
  const google = createFakeGoogle({ first: '{}' });
  for (let i = 0; i < DAILY_CALLS.summary; i += 1) await google.ask();
  await assert.rejects(google.ask(), /used up/);
  await google.ask('ask');
  google.clock.time += 24 * 60 * 60_000;
  await google.ask();
});
