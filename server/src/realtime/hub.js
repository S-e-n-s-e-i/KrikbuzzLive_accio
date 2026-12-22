// The WebSocket hub. Normal HTTP is like asking "any news?" again and again.
// A WebSocket is a phone line that stays open, so the server can speak first.
//
// Fans connect to /ws?matchId=demo&since=41 and receive ball 42 onwards.
import { WebSocketServer } from 'ws';
import { HttpError } from '../lib/http-error.js';
import { parseSince } from '../lib/parse-since.js';

const MAX_UNSENT_BYTES = 1024 * 1024;

export function createHub({ runners, heartbeatMs = 30_000, audienceMs = 3000 }) {
  const wss = new WebSocketServer({
    noServer: true, // we check each request ourselves before accepting it
    maxPayload: 1024, // fans only listen here, so nothing large should arrive
  });
  const fansByMatch = new Map(); // match id -> Set of open sockets

  for (const [matchId, runner] of runners) {
    fansByMatch.set(matchId, new Set());
    runner.events.on('ball', (ball) => broadcast(matchId, ball));
  }

  // Sends one message to every fan of a match.
  function broadcast(matchId, message) {
    const text = JSON.stringify(message); // once, not once per fan
    for (const socket of fansByMatch.get(matchId)) sendTo(socket, text);
  }

  function sendTo(socket, text) {
    // If a fan's network is too slow, unsent messages pile up in our memory.
    // Hanging up is safe: they reconnect with their last seq and catch up.
    if (socket.bufferedAmount > MAX_UNSENT_BYTES) return socket.terminate();
    socket.send(text);
  }

  // A browser asks to turn its HTTP request into a WebSocket: an "upgrade".
  function handleUpgrade(req, tcpSocket, head) {
    let request;
    try {
      request = readRequest(req);
    } catch (error) {
      tcpSocket.on('error', () => {}); // they may have left already
      const status = error instanceof HttpError ? error.status : 400;
      tcpSocket.end(`HTTP/1.1 ${status} Refused\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`);
      return;
    }
    wss.handleUpgrade(req, tcpSocket, head, (socket) => welcome(socket, request));
  }

  function readRequest(req) {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname !== '/ws') throw new HttpError(404);
    const matchId = url.searchParams.get('matchId');
    if (!runners.has(matchId)) throw new HttpError(404);
    const since = url.searchParams.get('since');
    // Without `since`, the fan gets only new balls.
    return { matchId, since: since === null ? null : parseSince(since) };
  }

  function welcome(socket, { matchId, since }) {
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => fansByMatch.get(matchId).delete(socket));

    // Missed balls first, then live ones. There is no `await` between these two
    // steps, and Node runs one piece of code at a time, so no new ball can be
    // announced in the middle. That is what guarantees no gap and no repeat.
    if (since !== null) {
      for (const ball of runners.get(matchId).getBallsSince(since)) {
        socket.send(JSON.stringify(ball));
      }
    }
    fansByMatch.get(matchId).add(socket);
  }

  // A phone that loses signal does not say goodbye. So we ping every fan, and
  // anyone who has not answered by the next round is treated as gone.
  const heartbeat = setInterval(() => {
    for (const socket of wss.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping();
    }
  }, heartbeatMs);
  heartbeat.unref();

  // Tells fans how many are watching. Every few seconds is enough, and one
  // message then covers any number of people coming and going.
  const lastCounts = new Map();
  const audience = setInterval(() => {
    for (const [matchId, fans] of fansByMatch) {
      if (lastCounts.get(matchId) === fans.size) continue;
      lastCounts.set(matchId, fans.size);
      broadcast(matchId, { type: 'audience', count: fans.size });
    }
  }, audienceMs);
  audience.unref();

  return {
    attach: (server) => server.on('upgrade', handleUpgrade),
    broadcast,
    countFans: (matchId) => fansByMatch.get(matchId).size,
    close() {
      clearInterval(heartbeat);
      clearInterval(audience);
      // 1012 means "restarting": the web app reconnects straight away.
      for (const socket of wss.clients) socket.close(1012, 'Server is restarting');
    },
  };
}
