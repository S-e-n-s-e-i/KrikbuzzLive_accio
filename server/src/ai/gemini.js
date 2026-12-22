// The only file that talks to the AI (Google Gemini). Everything else asks this
// one for a JSON answer, and must cope when it says no: the AI can be slow, out
// of its daily allowance or switched off, and the match goes on regardless.

const URL_START = 'https://generativelanguage.googleapis.com/v1beta/models';

// The free plan allows roughly 500 calls a day for each of the two small models.
// Each use gets its own share, so that a busy chat cannot leave "Ask the match"
// with nothing.
export const DAILY_CALLS = { moderation: 250, ask: 250, commentary: 200, summary: 50 };

export class AiUnavailable extends Error {}
// The AI's own safety filter refused to read the input.
export class AiRefused extends Error {}

const FIRST_PAUSE_MS = 30_000;
const LONGEST_PAUSE_MS = 60 * 60_000;

// `models` are tried in order. Popular models are sometimes overloaded for a
// while, and each has its own daily allowance, so a second one covers both.
export function createAi({ apiKey, models = [], fetch = globalThis.fetch, now = Date.now }) {
  const usedToday = new Map(); // purpose -> number of calls
  const pauses = new Map(models.map((model) => [model, { until: 0, lengthMs: 0 }]));
  let today = null;
  let lastModel = null;

  // Google starts a new day at midnight in California.
  function startNewDayIfNeeded() {
    const day = new Date(now()).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    if (day !== today) usedToday.clear();
    today = day;
  }

  // After a failure, leave that model alone for a while: 30 seconds, then 1
  // minute, then 2, up to an hour. Asking again at once would only fail again.
  function pause(model) {
    const last = pauses.get(model).lengthMs;
    const lengthMs = Math.min(LONGEST_PAUSE_MS, Math.max(FIRST_PAUSE_MS, last * 2));
    pauses.set(model, { until: now() + lengthMs, lengthMs });
  }

  async function askForJson({ purpose, instructions, input, schema, timeoutMs = 10_000 }) {
    startNewDayIfNeeded();
    const used = usedToday.get(purpose) ?? 0;
    if (!apiKey) throw new AiUnavailable('no API key');
    if (used >= DAILY_CALLS[purpose]) throw new AiUnavailable(`daily ${purpose} calls used up`);
    const ready = models.filter((model) => now() >= pauses.get(model).until);
    if (ready.length === 0) throw new AiUnavailable('paused after errors');
    usedToday.set(purpose, used + 1);

    const requestBody = JSON.stringify({
      systemInstruction: { parts: [{ text: instructions }] },
      contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
      generationConfig: {
        temperature: 0.2,
        responseMimeType: 'application/json',
        responseJsonSchema: schema,
      },
    });

    const problems = [];
    let msLeft = timeoutMs;
    for (const [index, model] of ready.entries()) {
      // Keep half of the remaining time for the models that come after this one.
      const isLast = index === ready.length - 1;
      const msForThis = isLast ? msLeft : msLeft / 2;
      msLeft -= msForThis;
      try {
        const answer = await callModel(model, requestBody, msForThis);
        pauses.set(model, { until: 0, lengthMs: 0 });
        lastModel = model;
        return answer;
      } catch (error) {
        if (error instanceof AiRefused) throw error;
        pause(model);
        problems.push(`${model}: ${error.message}`);
      }
    }
    throw new AiUnavailable(problems.join(' | '));
  }

  async function callModel(model, requestBody, timeoutMs) {
    const response = await fetch(`${URL_START}/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      signal: AbortSignal.timeout(timeoutMs),
      body: requestBody,
    });
    const body = await response.json();
    if (!response.ok) throw new Error(`${response.status} ${body?.error?.message ?? ''}`);
    if (body.promptFeedback?.blockReason) throw new AiRefused(body.promptFeedback.blockReason);

    const text = (body.candidates?.[0]?.content?.parts ?? [])
      .filter((part) => !part.thought)
      .map((part) => part.text ?? '')
      .join('');
    return JSON.parse(text); // an answer that is not valid JSON counts as a failure
  }

  return { askForJson, isOn: Boolean(apiKey), getLastModel: () => lastModel };
}
