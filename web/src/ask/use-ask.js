import { useState } from 'react';
import { callApi } from '../api.js';

let nextId = 1;

// Keeps the questions and answers here, outside the tab, so that they are still
// there after a look at another tab.
export function useAsk(matchId) {
  const [exchanges, setExchanges] = useState([]); // { id, question, reply?, error? }

  async function send(question, token) {
    const id = nextId;
    nextId += 1;
    setExchanges((current) => [...current, { id, question }]);
    const finish = (result) => setExchanges((current) =>
      current.map((exchange) => (exchange.id === id ? { ...exchange, ...result } : exchange)));
    try {
      finish({ reply: await callApi(`/matches/${matchId}/ask`, { method: 'POST', token, body: { question } }) });
    } catch (cause) {
      finish({ error: cause.message });
    }
  }

  return { exchanges, send, isWaiting: exchanges.some(({ reply, error }) => !reply && !error) };
}
