// How to talk to each AI company. Every model becomes the same simple thing:
//   { name, writesWell, callsPerDay, call(request, signal) }  ->  the answer, parsed from JSON
// so the rest of the app does not care who answered.

// The AI's own safety filter refused to read the input.
export class AiRefused extends Error {}

const GEMINI_MODELS = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash'];
const GROQ_MODELS = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'];
// What the free plans allowed in December 2026. Groq went from 1,000 to 100 that
// month, so these can change. If one is wrong, the company's own refusal still
// makes us move on to the next model.
const CALLS_PER_DAY = {
  'gemini-3.5-flash-lite': 500,
  'gemini-3.1-flash-lite': 500,
  'gemini-3.8-flash': 20,
  'openai/gpt-oss-20b': 100,
  'openai/gpt-oss-120b': 100,
};
// Quick enough for questions, but its commentary is flat.
const PLAIN_WRITERS = ['openai/gpt-oss-20b'];

// In the order they should be tried. The companies take turns, because when one
// model of a company is overloaded, its others often are too.
export function createModels({ geminiKey, groqKey, fetch = globalThis.fetch }) {
  const gemini = geminiKey ? GEMINI_MODELS.map((name) => createGeminiModel(name, geminiKey, fetch)) : [];
  const groq = groqKey ? GROQ_MODELS.map((name) => createGroqModel(name, groqKey, fetch)) : [];
  const inTurns = [];
  for (let i = 0; i < Math.max(gemini.length, groq.length); i += 1) {
    inTurns.push(...[gemini[i], groq[i]].filter(Boolean));
  }
  return inTurns;
}

function createGeminiModel(name, apiKey, fetch) {
  return {
    name,
    writesWell: !PLAIN_WRITERS.includes(name),
    callsPerDay: CALLS_PER_DAY[name],
    async call({ instructions, input, schema, temperature = 0.2 }, signal) {
      const body = await post(
        fetch,
        `https://generativelanguage.googleapis.com/v1beta/models/${name}:generateContent`,
        { 'x-goog-api-key': apiKey },
        {
          systemInstruction: { parts: [{ text: instructions }] },
          contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
          generationConfig: {
            temperature,
            responseMimeType: 'application/json',
            responseJsonSchema: schema,
          },
        },
        signal,
      );
      if (body.promptFeedback?.blockReason) throw new AiRefused(body.promptFeedback.blockReason);
      const text = (body.candidates?.[0]?.content?.parts ?? [])
        .filter((part) => !part.thought)
        .map((part) => part.text ?? '')
        .join('');
      return JSON.parse(text);
    },
  };
}

function createGroqModel(name, apiKey, fetch) {
  return {
    name,
    writesWell: !PLAIN_WRITERS.includes(name),
    callsPerDay: CALLS_PER_DAY[name],
    async call({ instructions, input, schema, temperature = 0.2 }, signal) {
      const body = await post(
        fetch,
        'https://api.groq.com/openai/v1/chat/completions',
        { Authorization: `Bearer ${apiKey}` },
        {
          model: name,
          temperature,
          reasoning_effort: 'low', // these answers need speed, not long thought
          messages: [
            { role: 'system', content: instructions },
            { role: 'user', content: JSON.stringify(input) },
          ],
          response_format: {
            type: 'json_schema',
            json_schema: { name: 'answer', strict: true, schema },
          },
        },
        signal,
      );
      return JSON.parse(body.choices[0].message.content);
    },
  };
}

async function post(fetch, url, headers, body, signal) {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal,
  });
  const answer = await response.json();
  if (!response.ok) throw new Error(`${response.status} ${answer?.error?.message ?? ''}`.trim());
  return answer;
}
