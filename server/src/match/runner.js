// Keeps one match going: every few seconds it bowls a ball, saves it, and then
// announces it. Other parts of the app (the WebSocket hub, predictions, AI)
// listen with runner.events.on('ball', ...), so this file does not need to
// know that any of them exist.
import { EventEmitter } from 'node:events';
import {
  deleteRoundsBefore, findBallsSince, insertBall, saveMatch, updateCommentary,
} from './ball-store.js';
import { applyBall, newMatchState, prepareForNextBall, scoreOf } from '../../../shared/rules.js';
import { simulateBall } from './simulator.js';

// With two servers, only one bowls. Whoever bowled the last ball bowls the next.
// The others wait this much longer, so they step in only if that ball is late.
const STANDBY_MS = 400;

// `commentate` returns a line for a ball at once, from memory. It must not wait
// for anything, because every fan is waiting for the ball.
export async function createMatchRunner({
  db, match, intervalMs = 2500, random = Math.random, commentate = () => null,
}) {
  const events = new EventEmitter();
  let state = null;
  let lastSeq = 0;
  // Every ball of this round and the last, in order. Fans who reconnect are
  // served from here, so a thousand of them returning at once costs the
  // database nothing.
  let recentBalls = [];

  let running = false;
  let timer = null;
  let nextBallAt = 0;

  // Reads the saved balls we do not have yet and plays them through the rules.
  // At startup that is all of them, which rebuilds the exact state of the match,
  // so a restart continues mid-over instead of starting again.
  async function catchUpWithDatabase() {
    for (const ball of await findBallsSince(db, match.id, lastSeq)) replay(ball);
  }

  function replay(ball) {
    const next = state
      ? prepareForNextBall(structuredClone(state), match)
      : newMatchState(match, ball.round);
    applyBall(next, ball);
    accept(ball, next);
  }

  // A saved ball becomes part of the match, and everyone is told. `bowledHere` is
  // false for a ball that another copy of the server bowled.
  function accept(ball, newState, bowledHere = false) {
    state = newState;
    lastSeq = ball.seq;
    recentBalls.push(ball);
    if (recentBalls[0].round < ball.round - 1) {
      recentBalls = recentBalls.filter(({ round }) => round >= ball.round - 1);
    }
    if (running && !bowledHere) setTimer(Date.now() + intervalMs + STANDBY_MS);
    events.emit('ball', ball, { bowledHere });
  }

  function rememberCommentary(seq, commentary) {
    recentBalls = recentBalls.map((ball) => (ball.seq === seq ? { ...ball, commentary } : ball));
  }

  async function bowlOneBall(outcome) {
    // Work on a copy. If saving fails, the real state has not changed and the
    // next attempt starts from the right place.
    const next = prepareForNextBall(structuredClone(state), match);
    const startsNewRound = next.round !== state.round;
    const delivery = simulateBall({ state: next, match, random, outcome });
    applyBall(next, delivery);

    const ball = await insertBall(
      db, match.id, lastSeq + 1, delivery, scoreOf(next), commentate(delivery),
    );
    if (!ball) {
      // Another copy of the server bowled this one first. Take its ball instead,
      // which also passes it on to the fans connected to us.
      await catchUpWithDatabase();
      return null;
    }
    accept(ball, next, true); // only after saving, never before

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
  function inTurn(work) {
    const result = queue.then(work);
    queue = result.catch(() => {}); // one failure must not block the next ball
    return result;
  }
  const bowl = (outcome) => inTurn(() => bowlOneBall(outcome));

  // Another server says it bowled this ball, and has already saved it.
  const takeBall = (ball) => inTurn(async () => {
    if (ball.seq <= lastSeq) return; // we have it
    if (ball.seq === lastSeq + 1) replay(ball);
    else await catchUpWithDatabase(); // we missed some in between
  });

  function setTimer(time) {
    clearTimeout(timer);
    nextBallAt = time;
    timer = setTimeout(onTimer, time - Date.now());
  }

  async function onTimer() {
    const due = nextBallAt;
    // If a ball from another server arrives first, ours is no longer due.
    const isStillDue = () => nextBallAt === due;
    try {
      await inTurn(() => (isStillDue() ? bowlOneBall() : null));
    } catch (error) {
      console.error(`Could not bowl in match ${match.id}, will try again:`, error.message);
    }
    if (!running || !isStillDue()) return;
    // Count from when this ball was due, not from when saving it finished.
    // Otherwise every save would push the whole match a little later.
    setTimer(Math.max(due + intervalMs, Date.now()));
  }

  await saveMatch(db, match);
  await catchUpWithDatabase();
  state ??= newMatchState(match, 1); // a brand new match has no balls yet

  return {
    match,
    events,
    bowl,
    takeBall,
    getState: () => state,
    getLastSeq: () => lastSeq,
    // Replaces the line of a ball that has already gone out.
    async setCommentary(seq, commentary) {
      await updateCommentary(db, match.id, seq, commentary);
      rememberCommentary(seq, commentary);
    },
    rememberCommentary,
    getBallsSince: (since) => recentBalls.filter((ball) => ball.seq > since),
    start() {
      running = true;
      setTimer(Date.now());
    },
    async stop() {
      running = false;
      clearTimeout(timer);
      await queue; // let a ball that is being saved finish
    },
  };
}
