import { useCallback, useEffect, useState } from 'react';
import { callApi } from '../api.js';

const NO_PICKS = { mine: [], computer: [] };

// Everything about the prediction game that comes from the server.
export function useGame(matchId, token) {
  const [live, setLive] = useState(null); // { round, leaderboard } for this match
  const [forecast, setForecast] = useState(null);
  const [picks, setPicks] = useState(NO_PICKS);
  const [error, setError] = useState(null);

  // Called for every WebSocket message that is not a ball. useCallback keeps it
  // the same function between redraws.
  const onMessage = useCallback((message) => {
    if (message.type === 'leaderboard') setLive(message);
    if (message.type === 'forecast') setForecast(message.forecast);
  }, []);

  const loadPicks = useCallback(async (currentToken) => {
    const { predictions, computer } = await callApi(`/matches/${matchId}/predictions`, { token: currentToken });
    setPicks({ mine: predictions, computer });
  }, [matchId]);

  useEffect(() => {
    callApi(`/matches/${matchId}/leaderboard?scope=match`)
      // A live message may have arrived first, and it is newer.
      .then(({ leaderboard }) => setLive((current) => current ?? { leaderboard }))
      .catch(() => {}); // the next over brings a fresh one
  }, [matchId]);

  useEffect(() => {
    setError(null);
    if (!token) return setPicks(NO_PICKS);
    loadPicks(token).catch(() => {}); // picks still save, they are just not shown yet
  }, [token, loadPicks]);

  async function predict(over, bucket, currentToken = token) {
    setError(null);
    // Show the choice at once, and take it back if the server refuses.
    setPicks((current) => ({ ...current, mine: [...current.mine, { ...over, bucket }] }));
    try {
      const { innings, over: number } = over;
      await callApi(`/matches/${matchId}/predictions`, {
        method: 'POST', token: currentToken, body: { innings, over: number, bucket },
      });
    } catch (cause) {
      setError(cause.message);
      setPicks((current) => ({
        ...current, mine: current.mine.filter((pick) => pick.bucket !== bucket || pick.over !== over.over),
      }));
    }
    await loadPicks(currentToken).catch(() => {}); // also reveals the computer's choice
  }

  return { live, forecast, picks, error, predict, onMessage };
}
