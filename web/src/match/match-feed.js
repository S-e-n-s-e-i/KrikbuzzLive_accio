// Keeps the browser's copy of the match up to date. It knows nothing about
// React: it calls onChange with a fresh snapshot whenever something changes.
//
// Balls pass through two steps. They are RECEIVED from the server as fast as
// the network allows, then SHOWN on screen at a speed a person can follow.
// That is what lets a returning fan watch the balls they missed.
import { applyBall, newMatchState, prepareForNextBall } from '../../../shared/rules.js';

const SILENCE_LIMIT_MS = 10_000; // a ball comes every 2.5 s, so this means trouble
const MAX_RETRY_MS = 10_000;
const CATCH_UP_FROM = 3; // fewer missed balls than this are simply shown
const TOO_MANY_TO_REPLAY = 60;

export function createMatchFeed({
  matchId, onChange, callApi, openSocket,
  isHidden = () => false,
  skipReplays = () => false,
  onOtherMessage = () => {}, // anything that is not a ball, such as a leaderboard
}) {
  let phase = 'loading'; // loading | ready | failed
  let connection = 'connecting'; // connecting | live | reconnecting | offline
  let error = null;
  let match = null;
  let state = null;
  let shown = []; // balls already on screen
  let queue = []; // balls received but not shown yet
  let lastReceived = 0;
  let catchUp = null; // { total, paceMs, balls, runs, wickets } while replaying
  let recap = null; // the same totals, once the replay is over

  let socket = null;
  let failedAttempts = 0;
  let retryTimer = null;
  let silenceTimer = null;
  let showTimer = null;
  let stopped = false;

  function notify() {
    if (stopped) return;
    onChange({
      phase, connection, error, match, state, recap,
      balls: shown,
      latestBall: shown.at(-1) ?? null,
      catchUp: catchUp && { total: catchUp.total, remaining: queue.length },
    });
  }

  // ---- Loading ----

  async function load() {
    clearTimeout(showTimer);
    showTimer = null;
    disconnect();
    if (phase !== 'ready') phase = 'loading';
    notify();
    try {
      const [matchData, ballData] = await Promise.all([
        callApi(`/matches/${matchId}`),
        callApi(`/matches/${matchId}/balls?since=0`),
      ]);
      match = matchData.match;
      state = newMatchState(match, ballData.balls[0]?.round ?? 1);
      shown = [];
      queue = [];
      catchUp = null;
      ballData.balls.forEach(show);
      lastReceived = shown.at(-1)?.seq ?? 0;
      phase = 'ready';
      error = null;
    } catch (cause) {
      phase = 'failed';
      error = cause.message;
      return notify();
    }
    notify();
    connect();
  }

  // ---- Connection ----

  function connect() {
    if (stopped) return;
    clearTimeout(retryTimer);
    const current = openSocket(lastReceived);
    socket = current;
    watchForSilence();

    current.onopen = () => {
      failedAttempts = 0;
      connection = 'live';
      notify();
    };
    current.onmessage = (event) => {
      watchForSilence();
      const message = JSON.parse(event.data);
      if (message.type === 'ball') receive(message);
      else if (message.type === 'commentary') replaceCommentary(message);
      else onOtherMessage(message);
    };
    current.onclose = () => {
      if (socket === current) reconnectLater();
    };
  }

  function disconnect() {
    clearTimeout(retryTimer);
    clearTimeout(silenceTimer);
    const old = socket;
    socket = null; // so its onclose is ignored
    old?.close();
  }

  // Waits longer after each failure, so a struggling server is not flooded. The
  // random part stops thousands of fans from all returning at the same instant.
  function reconnectLater() {
    disconnect();
    if (connection !== 'offline') connection = 'reconnecting';
    const waitMs = Math.min(MAX_RETRY_MS, 500 * 2 ** failedAttempts);
    failedAttempts += 1;
    retryTimer = setTimeout(connect, waitMs * (0.5 + Math.random() / 2));
    notify();
  }

  // A dead connection can look open for minutes. If balls stop, start again.
  function watchForSilence() {
    clearTimeout(silenceTimer);
    silenceTimer = setTimeout(reconnectLater, SILENCE_LIMIT_MS);
  }

  // ---- Balls ----

  function receive(ball) {
    if (ball.seq <= lastReceived) return; // already have it
    // A jump means we were away longer than the server keeps balls: start fresh.
    if (ball.seq !== lastReceived + 1) return void load();
    lastReceived = ball.seq;
    queue.push(ball);
    // The short wait lets a burst of missed balls arrive together, so they can
    // be recognised as a catch-up. It is too short to notice on a live ball.
    showTimer ??= setTimeout(showNext, 50);
  }

  // A better line for a ball that has already been sent.
  function replaceCommentary({ seq, text }) {
    const replace = (ball) => (ball.seq === seq ? { ...ball, commentary: text } : ball);
    shown = shown.map(replace);
    queue = queue.map(replace);
    notify();
  }

  function showNext() {
    showTimer = null;
    // Nobody is looking. Keep the balls, and replay them when the fan returns.
    if (queue.length === 0 || isHidden()) return;

    if (!catchUp && queue.length >= CATCH_UP_FROM) {
      const paceMs = Math.min(700, Math.max(130, 7000 / queue.length));
      catchUp = { total: queue.length, paceMs, balls: 0, runs: 0, wickets: 0 };
      recap = null;
      if (skipReplays() || queue.length > TOO_MANY_TO_REPLAY) return skipToLive();
    }
    show(queue.shift());
    if (catchUp && queue.length === 0) finishCatchUp();
    if (queue.length > 0) showTimer = setTimeout(showNext, catchUp?.paceMs ?? 300);
    notify();
  }

  function show(ball) {
    // A copy, because React only redraws when it is given a new object.
    const next = prepareForNextBall(structuredClone(state), match);
    applyBall(next, ball);
    state = next;
    // Keep this playing of the match and the last, as the server does.
    shown = [...shown.filter(({ round }) => round >= ball.round - 1), ball];
    if (catchUp) {
      catchUp.balls += 1;
      catchUp.runs += ball.runs;
      catchUp.wickets += ball.wicket ? 1 : 0;
    }
  }

  function finishCatchUp() {
    const { balls, runs, wickets } = catchUp;
    recap = { balls, runs, wickets };
    catchUp = null;
  }

  function skipToLive() {
    clearTimeout(showTimer);
    showTimer = null;
    queue.forEach(show);
    queue = [];
    if (catchUp) finishCatchUp();
    notify();
  }

  return {
    start: load,
    retry: load,
    skipToLive,
    dismissRecap() {
      recap = null;
      notify();
    },
    // The fan came back to this tab.
    resume() {
      if (queue.length > 0) showTimer ??= setTimeout(showNext, 50);
    },
    setOnline(isOnline) {
      if (phase !== 'ready') return isOnline ? void load() : undefined;
      if (isOnline) {
        failedAttempts = 0;
        connection = 'reconnecting';
        connect();
      } else {
        disconnect();
        connection = 'offline';
      }
      notify();
    },
    stop() {
      stopped = true;
      clearTimeout(showTimer);
      disconnect();
    },
  };
}
