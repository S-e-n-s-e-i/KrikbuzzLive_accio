import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { AiUnavailable } from '../src/ai/client.js';
import { CANNOT_ANSWER, namesIn } from '../src/ask/ask.js';
import { findQuickAnswer } from '../src/ask/quick-answers.js';
import { isSupported, numbersIn } from '../src/ask/verify.js';
import { isGoodLine } from '../src/commentary/check-line.js';
import { situationOf, SITUATIONS } from '../src/commentary/situations.js';
import { demoMatch } from '../src/match/demo-match.js';
import { connectFan } from './fake-fan.js';
import { startTestServer } from './helpers.js';

// Stands in for the AI. Each test says how it should answer each kind of request.
let answers = {};
const requests = [];
const fakeAi = {
  isOn: true,
  async askForJson({ purpose, input }) {
    requests.push({ purpose, input });
    const answer = answers[purpose];
    if (!answer) throw new AiUnavailable('switched off for this test');
    return answer(input);
  },
};

let api;
let fan;
before(async () => {
  api = await startTestServer({ ai: fakeAi });
  const { body } = await api.post('/api/auth/signup', {
    email: 'ask@example.com', password: 'cover-drive-4', name: 'Asker',
  });
  fan = body;
  for (let i = 0; i < 60; i += 1) await api.runner.bowl();
});
after(() => api.stop());
beforeEach(() => { answers = {}; requests.length = 0; });

let askCount = 0;
async function ask(question) {
  // A new fan now and then, because each may ask only 10 questions a minute.
  if (askCount % 8 === 7) {
    fan = (await api.post('/api/auth/signup', {
      email: `ask${askCount}@example.com`, password: 'cover-drive-4', name: 'Asker',
    })).body;
  }
  askCount += 1;
  return api.post('/api/matches/demo/ask', { question }, { token: fan.token });
}
const topScorer = async () => {
  const { rows } = await api.db.query(
    `SELECT batter, sum(runs_bat)::int AS runs, count(*) FILTER (WHERE extra_type IS DISTINCT FROM 'wide')::int AS balls
     FROM balls WHERE round = 1 GROUP BY batter ORDER BY runs DESC LIMIT 1`,
  );
  return rows[0];
};

test('"who is the top scorer?" matches a fresh count of the stored balls, without the AI', async () => {
  const { runs, balls, batter } = await topScorer();
  for (const question of ['who is the top scorer?', 'Who’s the top scorer in this match?', 'TOP SCORER', 'who has scored the most runs so far']) {
    const { status, body } = await ask(question);
    assert.equal(status, 200);
    assert.ok(body.answer.includes(batter), body.answer);
    assert.ok(body.answer.includes(`${runs} runs from ${balls} balls`), body.answer);
  }
  assert.equal(requests.length, 0);
});

test('a quick answer needs the whole question to match', () => {
  const facts = [
    { id: 'top_scorer', text: 'T' }, { id: 'score', text: 'S' }, { id: 'forecast', text: 'F' },
    { id: 'innings1_batter_Joel Tharakan', text: 'J' }, { id: 'innings1_bowler_Manish Goud', text: 'G' },
  ];
  const { playerNames } = namesIn(demoMatch);
  const find = (question) => findQuickAnswer(question, facts, playerNames)?.text ?? null;
  assert.equal(find('What’s the score?'), 'S');
  assert.equal(find('tell me who is going to win please'), 'F');
  assert.equal(find('How many runs has Tharakan scored?'), 'J');
  assert.equal(find('how many wickets has manish goud taken'), 'G');
  for (const question of [
    'Who is the top scorer in the IPL?', 'Who was the top scorer in the 2011 World Cup',
    'Is Tharakan the top scorer?', 'How many runs has Kohli scored?', 'What is the score in the other match?',
    'Who is the top scorer for Malabar?',
  ]) assert.equal(find(question), null, question);
});

test('an AI answer is given when its numbers are in the facts it used', async () => {
  answers.ask = ({ facts }) => {
    const fact = facts.find(({ id }) => id === 'innings1_extras');
    return { canAnswer: true, answer: `Extras so far: ${numbersIn(fact.text)[0]}.`, factIds: ['innings1_extras'] };
  };
  const { body } = await ask('how generous have the bowlers been with free runs?');
  assert.equal(body.by, 'ai');
  assert.match(body.answer, /^Extras so far/);
  assert.equal(body.facts.length, 1);
});

test('an invented number never reaches the fan, who gets the real facts instead', async () => {
  answers.ask = () => ({ canAnswer: true, answer: 'There were 987 extras.', factIds: ['innings1_extras'] });
  const { body } = await ask('tell me about those bonus runs');
  assert.ok(!body.answer.includes('987'));
  assert.match(body.answer, /extras? in the first innings/);
  assert.equal(body.by, 'scorecard');
});

test('the AI may not decide by itself who has the most of something', async () => {
  answers.ask = ({ facts }) => {
    const bowler = facts.find(({ id }) => id.startsWith('innings1_bowler_'));
    return { canAnswer: true, answer: `${bowler.text.split(' (')[0]} was the best of the lot.`, factIds: [bowler.id] };
  };
  const { body } = await ask('who impressed with the ball?');
  assert.equal(body.by, 'scorecard');
  assert.ok(!body.answer.includes('best of the lot'));

  const { rows } = await api.db.query(
    `SELECT bowler, count(*)::int AS dots FROM balls
     WHERE round = 1 AND runs_bat + extras = 0 GROUP BY bowler ORDER BY dots DESC LIMIT 1`,
  );
  const fact = api.ask.getFacts().find(({ id }) => id === 'most_dot_balls').text;
  assert.ok(fact.includes(rows[0].bowler) && fact.endsWith(`: ${rows[0].dots}.`), fact);
});

test('what the data cannot answer is refused', async () => {
  answers.ask = () => ({ canAnswer: false, answer: '', factIds: [] });
  assert.equal((await ask('What is the weather in Kochi?')).body.answer, CANNOT_ANSWER);
  // Claiming to know, but without any evidence, is refused too.
  answers.ask = () => ({ canAnswer: true, answer: 'Kohli, obviously.', factIds: ['made_up'] });
  assert.equal((await ask('Who is the best batter in the world?')).body.answer, CANNOT_ANSWER);
});

test('when the AI is away, the fan is told what still works', async () => {
  const { status, body } = await ask('compare the middle overs for me');
  assert.equal(status, 200);
  assert.match(body.answer, /right now/);
  answers.ask = () => ({ canAnswer: false, answer: '', factIds: [] });
  assert.equal((await ask('compare the middle overs for me')).body.answer, CANNOT_ANSWER, 'asked again, not remembered');
});

test('the same question at the same moment uses one AI call', async () => {
  answers.ask = () => ({ canAnswer: false, answer: '', factIds: [] });
  await ask('Something unusual?');
  await ask('something unusual?');
  assert.equal(requests.length, 1);
  await api.runner.bowl();
  await ask('something unusual?');
  assert.equal(requests.length, 2, 'the match has moved on, so it is asked again');
});

test('asking needs a login, a question, and some patience', async () => {
  assert.equal((await api.post('/api/matches/demo/ask', { question: 'score' })).status, 401);
  for (const question of [undefined, '', '  ', 7, 'x'.repeat(201)]) assert.equal((await ask(question)).status, 400);
  const { body } = await api.post('/api/auth/signup', { email: 'many@example.com', password: 'cover-drive-4', name: 'Many' });
  const results = await Promise.all(Array.from({ length: 12 }, () =>
    api.post('/api/matches/demo/ask', { question: 'score' }, { token: body.token })));
  assert.equal(results.filter(({ status }) => status === 429).length, 2);
});

test('the number check catches wrong numbers, wrong players and strangers', () => {
  const names = namesIn(demoMatch);
  const facts = [
    'Joel Tharakan (Malabar Monsoon) has 45 runs from 30 balls, strike rate 150.',
    'Harsh Reddy (Deccan Comets) has 12 runs from 9 balls.',
    'Manish Goud has 2 wickets for 24 runs in 3.2 overs.',
  ];
  const isOk = (text) => isSupported(text, facts, names);
  for (const text of [
    'Tharakan has 45 from 30 balls. Reddy made 12.', 'Goud has two wickets in 3.2 overs!', 'Tharakan leads the way for Malabar Monsoon.',
    'That one from Goud was special.', 'After 3.2 overs Goud has 2 wickets.', 'थारकन ने 45 रन बनाए', 'Tharakan’s 45 is the best.',
  ]) assert.ok(isOk(text), text);
  for (const text of [
    'Tharakan has 46 runs.', 'Reddy has 45 runs.', 'Goud has three wickets.', 'Goud has no wickets.',
    'Tharakan has 45, while Kurup is out.', 'He bats like Kohli with 45 runs.', 'Kohli has 45 runs.', 'Tharakan is 5 short of fifty runs.',
  ]) assert.ok(!isOk(text), text);
});

test('every ball has commentary at once, and AI lines take over as they are written', async () => {
  const before = await api.runner.bowl('4');
  assert.match(before.commentary, /for four\.$/, 'a plain line until the AI has written some');

  answers.commentary = (batch) => ({
    situations: batch.map(({ id, blanks }) => ({
      id,
      lines: blanks.includes('{out}') ? ['{out} is beaten by the throw from {fielder}.'] : [
        '{batter} meets it sweetly off {bowler}.',
        '{batter} hits it 90 metres!', // a number it was not given
        'The crowd goes wild for {batter}!', // something it cannot know
        'Kohli watches as {batter} plays.', // a name it was not given
        'A fine moment.', // no blank, so nothing about this ball
      ],
    })),
  });
  while (await api.library.writeMore() > 0);
  assert.equal(api.library.countMissing(), 0);
  const { rows } = await api.db.query('SELECT DISTINCT line FROM commentary_lines');
  assert.deepEqual(rows.map(({ line }) => line).sort(), [
    '{batter} meets it sweetly off {bowler}.', '{out} is beaten by the throw from {fielder}.',
  ], 'only the good lines were kept');

  const ball = await api.runner.bowl('4');
  const [batter, bowler] = [ball.batter, ball.bowler].map((name) => name.split(' ').at(-1));
  assert.equal(ball.commentary, `${batter} meets it sweetly off ${bowler}.`);
});

test('every ball the simulator can bowl has a situation, and lines are checked against it', async () => {
  const keys = new Set(SITUATIONS.map(({ key }) => key));
  assert.equal(keys.size, SITUATIONS.length);
  for (let i = 0; i < 400; i += 1) {
    const ball = await api.runner.bowl();
    const style = demoMatch.teams.flatMap((team) => team.players).find(({ name }) => name === ball.bowler).bowls;
    assert.ok(keys.has(situationOf(ball, style)), situationOf(ball, style));
    assert.ok(ball.commentary.length > 5 && !/[{}]|undefined/.test(ball.commentary), ball.commentary);
  }
  const four = SITUATIONS.find(({ key }) => key === '4|pull|spin');
  assert.ok(isGoodLine('{batter} pulls {bowler} away for four!', four));
  assert.ok(!isGoodLine('{batter} pulls {bowler} away for six!', four));
  assert.ok(!isGoodLine('{fielder} can only watch {batter}.', four));
  assert.ok(!isGoodLine('{batter} plays a pull, four, off {bowler}.', four), 'a list, not commentary');
  assert.ok(!isGoodLine('Kohli would be proud of that from {batter}.', four));
});

test('a wicket gets its own line from real figures, but only a supported one', async () => {
  const watcher = connectFan(api.wsUrl);
  await watcher.opened;
  const messages = [];
  watcher.socket.on('message', (data) => messages.push(JSON.parse(data)));
  await new Promise((resolve) => { setTimeout(resolve, 20); });
  const settle = () => new Promise((resolve) => { setTimeout(resolve, 60); });
  const sent = () => messages.filter(({ type }) => type === 'commentary');

  answers.commentary = (facts) => ({ line: facts[0] });
  const ball = await api.runner.bowl('wicket');
  await settle();
  assert.equal(sent().length, 1);
  assert.equal(sent()[0].seq, ball.seq);
  const [stored] = (await api.get(`/api/matches/demo/balls?since=${ball.seq - 1}`)).body.balls;
  assert.equal(stored.commentary, sent()[0].text, 'a returning fan sees the same line');

  answers.commentary = () => ({ line: 'Gone for a brilliant 999, what a loss that is!' });
  await api.runner.bowl('wicket');
  await settle();
  assert.equal(sent().length, 1);
  watcher.socket.close();
});

test('an innings ends with a summary and three highlights, and the AI may improve it once', async () => {
  const finishInnings = async () => {
    let ball;
    do ball = await api.runner.bowl(); while (!ball.score.inningsOver);
    await api.summaries.whenIdle();
    return ball;
  };
  const read = async () => (await api.get('/api/matches/demo/summary')).body.summary;

  answers.summary = () => ({ summary: 'They made 4321 runs.', highlights: ['a', 'b', 'c'] });
  const ball = await finishInnings();
  const plain = await read();
  assert.equal(plain.innings, ball.innings);
  assert.equal(plain.writtenBy, 'scorecard');
  assert.equal(plain.highlights.length, 3);
  assert.ok(plain.highlights.every((text) => text?.length > 10), JSON.stringify(plain));
  assert.ok(plain.summary.includes(`${ball.score.runs} for ${ball.score.wickets}`));
  await api.summaries.whenIdle();
  assert.equal((await read()).writtenBy, 'scorecard', 'the version with an invented number was not used');

  answers.summary = (facts) => ({ summary: facts[0], highlights: facts.slice(1, 4) });
  await finishInnings();
  await read(); // someone reads it, so the AI is asked
  await api.summaries.whenIdle();
  assert.equal((await read()).writtenBy, 'ai');
});
