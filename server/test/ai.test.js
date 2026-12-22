import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AiUnavailable, createAi, DAILY_CALLS } from '../src/ai/client.js';
import { AiRefused, createModels } from '../src/ai/providers.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Pretend models. Each behaviour is a function, 'busy', 'hangs', or a delay in ms.
function setUp(behaviours) {
  const asked = [];
  const stopped = [];
  const clock = { time: Date.parse('2026-12-23T12:00:00Z') };
  const models = Object.keys(behaviours).map((name) => ({
    name,
    callsPerDay: 1000,
    async call(request, signal) {
      asked.push(name);
      signal.addEventListener('abort', () => stopped.push(name));
      const behaviour = behaviours[name];
      if (behaviour === 'busy') throw new Error('503 busy');
      if (behaviour === 'refuses') throw new AiRefused('SAFETY');
      if (behaviour === 'hangs') await new Promise(() => {});
      await wait(behaviour);
      return { from: name };
    },
  }));
  const ai = createAi({ models, now: () => clock.time });
  const ask = (options) =>
    ai.askForJson({ purpose: 'summary', patienceMs: 20, timeoutMs: 200, ...options });
  return { ai, ask, asked, stopped, clock, behaviours };
}

test('a quick first model answers alone', async () => {
  const { ask, asked } = setUp({ first: 0, second: 0 });
  assert.deepEqual(await ask(), { from: 'first' });
  await wait(40);
  assert.deepEqual(asked, ['first']);
});

test('a busy model is replaced at once', async () => {
  const { ask, asked, ai } = setUp({ first: 'busy', second: 'busy', third: 0 });
  assert.deepEqual(await ask({ patienceMs: 10_000 }), { from: 'third' });
  assert.deepEqual(asked, ['first', 'second', 'third']);
  assert.equal(ai.getLastModel(), 'third');
});

test('a slow model is joined by the next, and the first answer wins', async () => {
  const { ask, asked, stopped } = setUp({ first: 'hangs', second: 5, third: 0 });
  assert.deepEqual(await ask(), { from: 'second' });
  assert.deepEqual(asked, ['first', 'second']);
  assert.deepEqual(stopped, ['first'], 'the loser is told to stop');
  await ask();
  assert.deepEqual(asked, ['first', 'second', 'second'], 'and is left alone for a while');
});

test('a slow model can still win if the others are worse', async () => {
  const { ask } = setUp({ first: 60, second: 'hangs', third: 'busy' });
  assert.deepEqual(await ask(), { from: 'first' });
});

test('when nobody answers, the error says why, and pauses grow until one recovers', async () => {
  const { ask, asked, clock, behaviours } = setUp({ first: 'busy', second: 'hangs' });
  await assert.rejects(ask(), (error) =>
    error instanceof AiUnavailable && error.message === 'first: 503 busy | second: too slow');
  await assert.rejects(ask(), /paused/);
  assert.equal(asked.length, 2, 'nothing is sent while all are paused');
  clock.time += 31_000;
  await assert.rejects(ask(), /503/);
  clock.time += 31_000;
  await assert.rejects(ask(), /paused/, 'the second pause is longer');
  clock.time += 31_000;
  behaviours.first = 0;
  assert.deepEqual(await ask(), { from: 'first' });
});

test('a refusal by the safety filter is passed on, not retried elsewhere', async () => {
  const { ask, asked } = setUp({ first: 'refuses', second: 0 });
  await assert.rejects(ask(), AiRefused);
  assert.deepEqual(asked, ['first']);
});

test('for writing, models that write well go first', async () => {
  const asked = [];
  const model = (name, writesWell) => ({
    name, writesWell, callsPerDay: 100, call: async ({ temperature }) => { asked.push([name, temperature]); return {}; },
  });
  const ai = createAi({ models: [model('quick', false), model('writer', true)] });
  await ai.askForJson({ purpose: 'library', forWriting: true });
  await ai.askForJson({ purpose: 'ask' });
  assert.deepEqual(asked, [['writer', 0.9], ['quick', 0.2]]);
});

test('each use of the AI has its own daily share', async () => {
  const { ask, clock } = setUp({ first: 0 });
  for (let i = 0; i < DAILY_CALLS.summary; i += 1) await ask();
  await assert.rejects(ask(), /used up/);
  await ask({ purpose: 'ask' });
  clock.time += 24 * 60 * 60_000;
  await ask();
});

test('background work leaves most of a model’s day to people who are waiting', async () => {
  const asked = { small: 0, large: 0 };
  const model = (name, callsPerDay) => ({
    name, callsPerDay, call: async () => { asked[name] += 1; return {}; },
  });
  const ai = createAi({ models: [model('small', 20), model('large', 100)] });
  const request = (purpose) => ai.askForJson({ purpose });
  for (let i = 0; i < 30; i += 1) await request('library');
  assert.deepEqual(asked, { small: 5, large: 25 }, 'a quarter of each');
  await assert.rejects(request('wickets'), /kept for fans/);
  await request('ask');
  await request('moderation');
  assert.deepEqual(asked, { small: 7, large: 25 }, 'fans are still served');
});

test('requests follow each company’s format, with the key only in a header', async () => {
  const requests = [];
  const fetch = async (url, options) => {
    requests.push({ url, headers: options.headers, body: JSON.parse(options.body) });
    const answer = url.includes('googleapis')
      ? { candidates: [{ content: { parts: [{ text: 'hmm', thought: true }, { text: '{"n":1}' }] } }] }
      : { choices: [{ message: { content: '{"n":1}' } }] };
    return { ok: true, json: async () => answer };
  };
  const models = createModels({ geminiKey: 'key-g', groqKey: 'key-q', fetch });
  assert.deepEqual(models.map(({ name }) => name).slice(0, 2), ['gemini-3.5-flash-lite', 'openai/gpt-oss-20b']);
  for (const model of models.slice(0, 2)) {
    assert.deepEqual(await model.call({ instructions: 'do', input: [1], schema: { type: 'object' } }), { n: 1 });
  }
  const [gemini, groq] = requests;
  assert.ok(requests.every(({ url }) => !url.includes('key-')));
  assert.equal(gemini.headers['x-goog-api-key'], 'key-g');
  assert.deepEqual(gemini.body.generationConfig.responseJsonSchema, { type: 'object' });
  assert.equal(groq.headers.Authorization, 'Bearer key-q');
  assert.equal(groq.body.response_format.json_schema.strict, true);
  assert.equal(createModels({}).length, 0);
});
