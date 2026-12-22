// When an innings ends: a short summary and three highlights.
//
// Code writes one immediately from the facts, so there is always a summary and
// it is always right. If the AI can tell it better, and passes the number check,
// its version takes over.
import { namesIn } from '../ask/ask.js';
import { isSupported } from '../ask/verify.js';

const INSTRUCTIONS = `You write the summary of one cricket innings for a match app.
You receive facts about it. Return:
- summary: two sentences that tell the story of the innings.
- highlights: exactly three, each one sentence of at most 18 words, about three different things, such as an innings, a bowler, a partnership or an over that mattered.

Use only the facts. Copy names and numbers exactly. Never calculate, and never mention anything that is not in the facts.`;

const SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    highlights: { type: 'array', items: { type: 'string' } },
  },
  required: ['summary', 'highlights'],
  additionalProperties: false,
};

export function createSummaries({ db, ai, runner, ask, tellEveryone, countFans }) {
  const { match } = runner;
  const names = namesIn(match);
  const factsFor = new Map(); // "round/innings" -> facts, for summaries the AI may still improve

  async function onInningsEnd(ball, facts, bowledHere) {
    const { round, innings } = ball;
    const texts = facts
      .filter(({ id }) => id.startsWith(`innings${innings}_`) || id === 'result')
      .map(({ text }) => text);
    factsFor.clear(); // only the newest one is worth improving
    factsFor.set(`${round}/${innings}`, texts);

    const plain = writePlainly(facts, ball);
    await save({ round, innings, ...plain, writtenBy: 'scorecard' });
    // One server is enough to ask the AI.
    if (bowledHere && countFans() > 0) await improve(round, innings, plain.title);
  }

  // Asks the AI for a better version. Tried once for each innings.
  async function improve(round, innings, title) {
    const key = `${round}/${innings}`;
    const facts = factsFor.get(key);
    if (!facts || !ai.isOn) return;
    factsFor.delete(key);
    try {
      const { summary, highlights } = await ai.askForJson({
        purpose: 'summary', instructions: INSTRUCTIONS, input: facts, schema: SCHEMA, timeoutMs: 20_000, patienceMs: 5000, forWriting: true,
      });
      const isComplete = typeof summary === 'string' && Array.isArray(highlights) && highlights.length === 3;
      if (!isComplete || ![summary, ...highlights].every((text) => isSupported(text, facts, names))) {
        throw new Error('the AI version did not match the facts');
      }
      await save({ round, innings, title, summary, highlights, writtenBy: 'ai' });
    } catch (error) {
      console.warn('Innings summary:', error.message); // the plain one stays
    }
  }

  async function save({ round, innings, title, summary, highlights, writtenBy }) {
    await db.query(
      `INSERT INTO innings_summaries (match_id, round, innings, title, summary, highlights, written_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (match_id, round, innings) DO UPDATE
         SET summary = EXCLUDED.summary, highlights = EXCLUDED.highlights, written_by = EXCLUDED.written_by
         WHERE EXCLUDED.written_by = 'ai'`,
      [match.id, round, innings, title, summary, JSON.stringify(highlights), writtenBy],
    );
    tellEveryone(match.id, { type: 'summary', summary: await findLatest() });
  }

  async function findLatest() {
    const { rows } = await db.query(
      `SELECT round, innings, title, summary, highlights, written_by AS "writtenBy"
       FROM innings_summaries WHERE match_id = $1 ORDER BY round DESC, innings DESC LIMIT 1`,
      [match.id],
    );
    return rows[0] ?? null;
  }

  let queue = Promise.resolve();
  function inTurn(work) {
    queue = queue.then(work).catch((error) => console.error('Innings summary:', error.message));
    return queue;
  }

  runner.events.on('ball', (ball, { bowledHere }) => {
    if (!ball.score.inningsOver) return;
    // Taken now, because the next innings may have begun by the time it is our turn.
    const facts = ask.getFacts();
    inTurn(() => onInningsEnd(ball, facts, bowledHere));
  });

  return {
    async getLatest() {
      const latest = await findLatest();
      // Nobody was watching when this innings ended, but someone is reading now.
      if (latest?.writtenBy === 'scorecard') inTurn(() => improve(latest.round, latest.innings, latest.title));
      return latest;
    },
    whenIdle: () => queue,
  };
}

// The version written by code.
function writePlainly(facts, ball) {
  const { innings, score } = ball;
  const find = (id) => facts.find((fact) => fact.id === id)?.text;
  const own = (name) => find(`innings${innings}_${name}`);
  const best = (role, value) => facts
    .filter(({ id }) => id.startsWith(`innings${innings}_${role}_`))
    .map(({ text }) => text)
    .toSorted((a, b) => value(b) - value(a))[0];
  const numberBefore = (word) => (text) => Number(text.match(new RegExp(`(\\d+) ${word}`))?.[1] ?? 0);

  return {
    title: `${score.battingTeam}, ${score.runs} for ${score.wickets}`,
    summary: [own('score'), innings === 2 ? find('result') : own('phase_15')].filter(Boolean).join(' '),
    highlights: [
      best('batter', numberBefore('runs?')),
      best('bowler', (text) => numberBefore('wickets?')(text) * 1000 - numberBefore('runs?')(text)),
      own('best_partnership') ?? own('biggest_over'),
    ],
  };
}
