// Commentary for every ball, without making any ball wait.
//
// The match bowls about 34,500 balls a day and a free AI plan allows a few
// hundred calls, so one call per ball is impossible. Instead the AI writes lines
// for each kind of ball in advance, in the background. When a ball is bowled, a
// line is chosen from memory and the names are filled in, which takes no time.
import { describeBall, lastName } from '../../../shared/describe-ball.js';
import { isGoodLine } from './check-line.js';
import { situationOf, SITUATIONS } from './situations.js';

const LINES_WANTED = 12; // for each situation
const SITUATIONS_PER_CALL = 8;
const LINES_PER_CALL = 5; // for each situation in the call
const SOON_MS = 15_000;
const LATER_MS = 10 * 60_000;

const INSTRUCTIONS = `You write ball-by-ball commentary for a cricket app, in the voice of a lively Indian radio commentator.
You receive a list of situations. For each one, write ${LINES_PER_CALL} different lines.

- One sentence per line, at most 16 words, in simple, vivid English.
- Keep names as blanks exactly like {batter} and {bowler}. Use only the blanks listed for that situation, and at least one.
- Say only what the description says. Never mention the score, the crowd, the weather, the captain, a review, earlier balls, distances or anything else you were not told.
- Use no digits. Mention runs only as the description gives them.
- Paint a picture of how the shot looked or what the bowler did. Never just list the facts.
- Make the lines clearly different from each other and from the ones already written. No clichés, no emojis.

Good: "{batter} leans in and strokes it through the covers, as easy as you like."
Good: "Too short from {bowler}, and {batter} swivels and hammers it over the ropes!"
Good: "Lovely loop from {bowler}, and {batter} can only pat it back."
Bad: "{batter} plays a cover drive, four, off {bowler}." That is a list, not commentary.`;

const SCHEMA = {
  type: 'object',
  properties: {
    situations: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'integer' }, lines: { type: 'array', items: { type: 'string' } } },
        required: ['id', 'lines'],
        additionalProperties: false,
      },
    },
  },
  required: ['situations'],
  additionalProperties: false,
};

export async function createCommentaryLibrary({ db, ai, match, random = Math.random }) {
  const linesBySituation = new Map(SITUATIONS.map(({ key }) => [key, []]));
  const lastUsed = new Map(); // so the same line does not come twice in a row
  const styleOf = new Map(
    match.teams.flatMap((team) => team.players.map((player) => [player.name, player.bowls])),
  );

  const { rows } = await db.query('SELECT situation, line FROM commentary_lines');
  for (const { situation: key, line } of rows) {
    const situation = SITUATIONS.find((one) => one.key === key);
    if (situation && isGoodLine(line, situation)) linesBySituation.get(key).push(line);
    // Written before a check was made stricter. Make room for a better one.
    else await db.query('DELETE FROM commentary_lines WHERE situation = $1 AND line = $2', [key, line]);
  }

  // A line for this ball, straight from memory. Until the AI has written one for
  // this kind of ball, a plain description takes its place.
  function commentate(ball) {
    const key = situationOf(ball, styleOf.get(ball.bowler));
    const lines = linesBySituation.get(key) ?? [];
    if (lines.length === 0) return `${describeBall(ball)}.`;
    const fresh = lines.length > 1 ? lines.filter((line) => line !== lastUsed.get(key)) : lines;
    const line = fresh[Math.floor(random() * fresh.length)];
    lastUsed.set(key, line);
    const names = {
      batter: ball.batter, bowler: ball.bowler, fielder: ball.wicket?.fielder, out: ball.wicket?.player,
    };
    return line.replace(/\{(\w+)\}/g, (_, blank) => lastName(names[blank]));
  }

  // Asks the AI for more lines, for the situations that have the fewest.
  // Returns how many were good enough to keep.
  async function writeMore() {
    const batch = SITUATIONS
      .filter(({ key }) => linesBySituation.get(key).length < LINES_WANTED)
      .toSorted((a, b) => linesBySituation.get(a.key).length - linesBySituation.get(b.key).length)
      .slice(0, SITUATIONS_PER_CALL);
    if (batch.length === 0) return 0;

    const reply = await ai.askForJson({
      purpose: 'commentary',
      instructions: INSTRUCTIONS,
      input: batch.map(({ key, description, blanks }, id) => ({
        id, situation: description, blanks: blanks.map((name) => `{${name}}`), alreadyWritten: linesBySituation.get(key),
      })),
      schema: SCHEMA,
      forWriting: true,
      timeoutMs: 45_000, // nobody is waiting, so take one model at a time
      patienceMs: 20_000,
    });
    let kept = 0;
    for (const { id, lines } of reply.situations ?? []) {
      const situation = batch[id];
      if (!situation || !Array.isArray(lines)) continue;
      for (const line of lines) {
        const known = linesBySituation.get(situation.key);
        if (known.length >= LINES_WANTED || known.includes(line) || !isGoodLine(line, situation)) continue;
        await db.query(
          'INSERT INTO commentary_lines (situation, line) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [situation.key, line.trim()],
        );
        known.push(line.trim());
        kept += 1;
      }
    }
    return kept;
  }

  const countMissing = () => [...linesBySituation.values()].filter((lines) => lines.length === 0).length;
  let timer = null;
  let isRunning = false;

  async function keepWriting() {
    let waitMs = LATER_MS;
    try {
      const kept = await writeMore();
      if (kept > 0) console.log(`Commentary: ${kept} new lines, ${countMissing()} kinds of ball still without one`);
      if (kept > 0 && countMissing() > 0) waitMs = SOON_MS;
    } catch (error) {
      console.warn('Commentary writer:', error.message);
      waitMs = LATER_MS / 5;
    }
    if (isRunning) timer = setTimeout(keepWriting, waitMs).unref();
  }

  return {
    commentate,
    writeMore,
    countMissing,
    start() {
      if (!ai.isOn) return;
      isRunning = true;
      timer = setTimeout(keepWriting, 1000).unref();
    },
    stop() {
      isRunning = false;
      clearTimeout(timer);
    },
  };
}
