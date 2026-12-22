// A pretend fan: connects to the WebSocket and keeps every ball it receives.
import { WebSocket } from 'ws';

export function connectFan(wsUrl, { since, matchId = 'demo', options } = {}) {
  const query = new URLSearchParams({ matchId, ...(since !== undefined && { since }) });
  const socket = new WebSocket(`${wsUrl}/ws?${query}`, options);
  const balls = [];
  socket.on('message', (data) => {
    const message = JSON.parse(data);
    if (message.type === 'ball') balls.push({ ...message, receivedAt: Date.now() });
  });

  return {
    socket,
    balls,
    seqs: () => balls.map((ball) => ball.seq),
    opened: new Promise((resolve, reject) => {
      socket.on('open', resolve);
      socket.on('error', reject);
    }),
    closed: new Promise((resolve) => { socket.on('close', resolve); }),
    async waitForSeq(seq, timeoutMs = 5000) {
      const deadline = Date.now() + timeoutMs;
      while ((balls.at(-1)?.seq ?? 0) < seq) {
        if (Date.now() > deadline) throw new Error(`Ball ${seq} never arrived`);
        await new Promise((resolve) => { setTimeout(resolve, 5); });
      }
    },
  };
}
