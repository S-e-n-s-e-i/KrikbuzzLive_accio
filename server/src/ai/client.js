// Everything that wants an answer from an AI asks here, and must cope when the
// answer is no. Models are often slow or overloaded, and every plan has a limit.
// The match goes on regardless.
import { AiRefused } from './providers.js';

// Each use gets its own daily share, so that a busy chat cannot leave "Ask the
// match" with nothing.
export const DAILY_CALLS = { moderation: 250, ask: 250, library: 60, wickets: 100, summary: 60 };

// Work that no fan is waiting for. It may use only the first quarter of what a
// model allows in a day. The rest is kept for people who asked something.
const BACKGROUND = new Set(['library', 'wickets', 'summary']);
const BACKGROUND_SHARE = 0.25;

export class AiUnavailable extends Error {}

const FIRST_PAUSE_MS = 30_000;
const LONGEST_PAUSE_MS = 60 * 60_000;

export function createAi({ models, now = Date.now }) {
  const usedToday = new Map(); // purpose -> number of questions
  const callsToday = new Map(); // model -> number of calls, for any purpose
  const pauses = new Map(models.map((model) => [model, { until: 0, lengthMs: 0 }]));
  let today = null;
  let lastModel = null;

  // Google, whose limits matter most here, starts a new day at midnight in California.
  function startNewDayIfNeeded() {
    const day = new Date(now()).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    if (day !== today) {
      usedToday.clear();
      callsToday.clear();
    }
    today = day;
  }

  // Leave a troubled model alone for a while: 30 seconds, then 1 minute, then 2,
  // up to an hour. Asking again at once would only fail again.
  function pause(model) {
    const last = pauses.get(model).lengthMs;
    const lengthMs = Math.min(LONGEST_PAUSE_MS, Math.max(FIRST_PAUSE_MS, last * 2));
    pauses.set(model, { until: now() + lengthMs, lengthMs });
  }

  function isKeptForFans(model, purpose) {
    if (!BACKGROUND.has(purpose)) return false;
    return (callsToday.get(model) ?? 0) >= model.callsPerDay * BACKGROUND_SHARE;
  }

  // `patienceMs` is how long to wait for one model before also asking the next.
  // Background work can be patient. When a fan is waiting, it should be short.
  // `forWriting` is for text that should sound good: better writers go first, and
  // a higher temperature gives more varied answers.
  async function askForJson({
    purpose, instructions, input, schema, timeoutMs = 10_000, patienceMs = 2000, forWriting = false,
  }) {
    startNewDayIfNeeded();
    if (models.length === 0) throw new AiUnavailable('no API key');
    const used = usedToday.get(purpose) ?? 0;
    if (used >= DAILY_CALLS[purpose]) throw new AiUnavailable(`daily ${purpose} calls used up`);
    const awake = models.filter((model) => now() >= pauses.get(model).until);
    if (awake.length === 0) throw new AiUnavailable('every model is paused after errors');
    const ready = awake.filter((model) => !isKeptForFans(model, purpose));
    if (ready.length === 0) throw new AiUnavailable('the remaining calls are kept for fans');
    usedToday.set(purpose, used + 1);
    if (forWriting) ready.sort((a, b) => Number(b.writesWell) - Number(a.writesWell));
    const temperature = forWriting ? 0.9 : 0.2;
    return race(ready, { instructions, input, schema, temperature }, timeoutMs, patienceMs);
  }

  // Asks the first model. If it fails, or is still thinking when our patience
  // runs out, asks the next one too. The first good answer wins.
  function race(ready, request, timeoutMs, patienceMs) {
    return new Promise((resolve, reject) => {
      const running = new Map(); // model -> what stops it
      const problems = [];
      let nextIndex = 0;
      let patienceTimer = null;

      function finish(settle, value) {
        clearTimeout(patienceTimer);
        clearTimeout(timeoutTimer);
        for (const [model, controller] of running) {
          running.delete(model);
          pause(model); // started before the winner and still not done: too slow
          controller.abort();
        }
        settle(value);
      }

      function askNext() {
        clearTimeout(patienceTimer);
        const model = ready[nextIndex];
        if (!model) return;
        nextIndex += 1;
        const controller = new AbortController();
        running.set(model, controller);
        callsToday.set(model, (callsToday.get(model) ?? 0) + 1);
        patienceTimer = setTimeout(askNext, patienceMs);

        model.call(request, controller.signal).then(
          (answer) => {
            if (!running.delete(model)) return; // the race is already over
            pauses.set(model, { until: 0, lengthMs: 0 });
            lastModel = model.name;
            finish(resolve, answer);
          },
          (error) => {
            if (!running.delete(model)) return;
            if (error instanceof AiRefused) return finish(reject, error);
            pause(model);
            problems.push(`${model.name}: ${error.message}`);
            if (nextIndex < ready.length) askNext();
            else if (running.size === 0) finish(reject, new AiUnavailable(problems.join(' | ')));
          },
        );
      }

      const timeoutTimer = setTimeout(() => {
        for (const model of running.keys()) problems.push(`${model.name}: too slow`);
        finish(reject, new AiUnavailable(problems.join(' | ')));
      }, timeoutMs);
      askNext();
    });
  }

  return { askForJson, isOn: models.length > 0, getLastModel: () => lastModel };
}
