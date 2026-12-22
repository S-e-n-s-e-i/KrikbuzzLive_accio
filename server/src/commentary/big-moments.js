// A line written specially for a wicket, using the real figures: how many the
// batter made, how the partnership went. The ball goes out at once with its line
// from the library, and this better one replaces it a moment later.
import { describeDismissal } from '../../../shared/describe-ball.js';
import { isSupported } from '../ask/verify.js';
import { namesIn } from '../ask/ask.js';

const INSTRUCTIONS = `You are a lively Indian radio commentator. A wicket has just fallen.
Write one sentence about it, at most 25 words, using only the facts you receive.
Copy names and numbers exactly. Never calculate, and never mention anything that is not in the facts, such as the crowd or the weather.`;

const SCHEMA = {
  type: 'object',
  properties: { line: { type: 'string' } },
  required: ['line'],
  additionalProperties: false,
};

export function createBigMoments({ ai, runner, tellEveryone, countFans }) {
  const { match } = runner;
  const names = namesIn(match);

  async function writeAbout(ball, facts) {
    const { line } = await ai.askForJson({
      purpose: 'wickets', instructions: INSTRUCTIONS, input: facts, schema: SCHEMA, timeoutMs: 8000, forWriting: true,
    });
    const text = typeof line === 'string' ? line.trim() : '';
    if (text.length < 15 || text.length > 200 || !isSupported(text, facts, names)) {
      throw new Error(`line not supported by the facts: ${text}`);
    }
    await runner.setCommentary(ball.seq, text);
    tellEveryone(match.id, { type: 'commentary', seq: ball.seq, text });
  }

  let latest = Promise.resolve();
  runner.events.on('ball', (ball, { bowledHere }) => {
    // Only when someone is watching, to save AI calls for when they matter.
    if (!ball.wicket || !bowledHere || countFans() === 0 || !ai.isOn) return;
    const innings = runner.getState().innings.at(-1);
    const out = innings.batting.find(({ name }) => name === ball.wicket.player);
    const facts = [
      `${out.name} is out, ${describeDismissal(out.out)}, for ${out.runs} runs from ${out.balls} balls.`,
      ball.shot ? `${out.name} went for a ${ball.shot.name}.` : '',
      `${ball.bowler} is the bowler. ${ball.wicket.fielder ? `${ball.wicket.fielder} is the fielder.` : ''}`,
      `${innings.battingTeam} are ${innings.runs} for ${innings.wickets} after ${ball.score.overs} overs.`,
    ].filter(Boolean);
    latest = writeAbout(ball, facts).catch((error) => {
      console.warn('Wicket commentary:', error.message); // the first line stays
    });
  });

  return { whenIdle: () => latest };
}
