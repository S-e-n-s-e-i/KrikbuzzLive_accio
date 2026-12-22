import { useCallback, useEffect, useState } from 'react';
import { callApi } from '../api.js';

const MAX_KEPT = 200;

// Adds messages, skipping any already here. My own message arrives twice: once
// as the answer to sending it, and once over the WebSocket like everyone else's.
function merge(current, incoming) {
  const known = new Set(current.map((message) => message.id));
  const fresh = incoming.filter((message) => !known.has(message.id));
  if (fresh.length === 0) return current;
  return [...current, ...fresh].sort((a, b) => a.id - b.id).slice(-MAX_KEPT);
}

export function useChat(matchId, connection) {
  const [messages, setMessages] = useState(null); // null until loaded
  const [error, setError] = useState(null);
  const [audience, setAudience] = useState(null);

  // Loads the latest messages each time the connection comes (back) to life, so
  // messages sent while we were away are not missed.
  const load = useCallback(() => {
    callApi(`/matches/${matchId}/chat`)
      .then((data) => { setMessages((current) => merge(current ?? [], data.messages)); setError(null); })
      .catch((cause) => setError(cause.message));
  }, [matchId]);
  useEffect(() => { if (connection === 'live') load(); }, [connection, load]);

  const onMessage = useCallback((message) => {
    if (message.type === 'chat') setMessages((current) => merge(current ?? [], [message.message]));
    if (message.type === 'chat-removed') {
      setMessages((current) => current?.filter(({ id }) => id !== message.id) ?? null);
    }
    if (message.type === 'audience') setAudience(message.count);
  }, []);

  // Throws if the message was not posted, so the form can keep the text.
  async function send(text, token) {
    const { message } = await callApi(`/matches/${matchId}/chat`, { method: 'POST', token, body: { text } });
    setMessages((current) => merge(current ?? [], [message]));
  }

  const remove = (id, token) => callApi(`/matches/${matchId}/chat/${id}`, { method: 'DELETE', token });

  return { messages, error, audience, load, onMessage, send, remove };
}
