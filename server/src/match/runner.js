// Keeps one match going: every few seconds it bowls a ball, saves it, and then
// announces it. Other parts of the app (the WebSocket hub, predictions, AI)
// listen with runner.events.on('ball', ...), so this file does not need to
// know that any of them exist.
import { EventEmitter } from 'node:events';
import {
  deleteRoundsBefore, findLatestRound, insertBall, saveMatch,
} from './ball-store.js';
import { applyBall, newMatchState, prepareForNextBall, scoreOf } from './rules.js';
import { simulateBall } from './simulator.js';

export async function createMatchRunner({ db, match, intervalMs = 2500, random = Math.random }) {
  const events = new EventEmitter();
  let state;
  let lastSeq;

  // Rebuilds the exact state of the match by replaying its saved balls, so a
  // restart continues mid-over instead of starting again.
  async function loadFromDatabase() {
    const balls = await findLatestRound(db, match.id);
    lastSeq = balls.at(-1)?.seq ?? 0;
    state = newMatchState(match, balls[0]?.round ?? 1);
    for (const ball of balls) {
      state = prepareForNextBall(state, match);
      applyBall(state, ball);
    }
  }

  async function bowlOneBall(outcome) {
    // Work on a copy. If saving fails, the real state has not changed and the
    // next attempt starts from the right place.
    const next = prepareForNextBall(structuredClone(state), match);
    const delivery = simulateBall({ state: next, match, random, outcome });
    applyBall(next, delivery);

    const ball = await insertBall(db, match.id, lastSeq + 1, delivery, scoreOf(next));
    if (!ball) {
      // Another copy of the server is bowling this match. Catch up with it.
      await loadFromDatabase();
      return null;
    }

    const startsNewRound = next.round !== state.round;
    state = next;
    lastSeq = ball.seq;
    events.emit('ball', ball); // only after saving, never before

    // The match loops forever but storage does not: keep this round and the last.
    // If this fails the ball still counts, and the next round cleans up again.
    if (startsNewRound) {
      await deleteRoundsBefore(db, match.id, state.round - 1).catch((error) => {
        console.error('Could not delete old rounds:', error.message);
      });
    }
    return ball;
  }

  // Balls are bowled strictly one after another. If the timer and an admin ask
  // at the same moment, the second waits for the first to finish.
  let queue = Promise.resolve();
  function bowl(outcome) {
    const result = queue.then(() => bowlOneBall(outcome));
    queue = result.catch(() => {}); // one failure must not block the next ball
    return result;
  }

  let timer = null;
  let running = false;
  let nextBallAt = 0;

  async function onTimer() {
    try {
      await bowl();
    } catch (error) {
      console.error(`Could not bowl in match ${match.id}, will try again:`, error.message);
    }
    if (!running) return;
    // Count from when this ball was due, not from when saving it finished.
    // Otherwise every save would push the whole match a little later.
    nextBallAt = Math.max(nextBallAt + intervalMs, Date.now());
    timer = setTimeout(onTimer, nextBallAt - Date.now());
  }

  await saveMatch(db, match);
  await loadFromDatabase();

  return {
    match,
    events,
    bowl,
    getState: () => state,
    getLastSeq: () => lastSeq,
    start() {
      running = true;
      nextBallAt = Date.now();
      onTimer();
    },
    async stop() {
      running = false;
      clearTimeout(timer);
      await queue; // let a ball that is being saved finish
    },
  };
}
