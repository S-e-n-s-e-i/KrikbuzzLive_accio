import { useCallback, useEffect, useState } from 'react';
import { callApi } from '../api.js';

// The summary of the innings that finished most recently.
export function useSummary(matchId) {
  const [latest, setLatest] = useState(null);

  useEffect(() => {
    callApi(`/matches/${matchId}/summary`)
      .then(({ summary }) => setLatest((current) => current ?? summary))
      .catch(() => {}); // not essential: the next innings brings a new one
  }, [matchId]);

  const onMessage = useCallback((message) => {
    if (message.type === 'summary') setLatest(message.summary);
  }, []);

  return { latest, onMessage };
}
