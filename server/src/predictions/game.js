// Gives out points when an over ends, then tells every fan the new leaderboard.
import {
  BUCKETS, bucketOf, endsOver, isSameOver, pointsFor,
} from '../../../shared/predictions.js';
import { findLeaderboard, findUnsettledOvers, settleOver } from './store.js';

const LIVE_LEADERBOARD_SIZE = 20;

export function createPredictionGame({ db, runner, broadcast }) {
  const matchId = runner.match.id;

  // Settles every finished over that still has predictions waiting. Normally
  // that is just the over that ended. After a crash it is also any over that
  // ended without its points being given, so nobody loses points to a restart.
  async function settleFinishedOvers() {
    const balls = runner.getBallsSince(0);
    const lastBall = balls.at(-1);
    if (!lastBall) return;

    for (const over of await findUnsettledOvers(db, matchId)) {
      const overBalls = balls.filter((ball) => isSameOver(ball, over));
      if (overBalls.length > 0) {
        if (!endsOver(overBalls.at(-1))) continue; // still being bowled
        const runs = overBalls.reduce((sum, ball) => sum + ball.runs, 0);
        const points = Object.fromEntries(
          BUCKETS.map((bucket) => [bucket, pointsFor(bucket, bucketOf(runs))]),
        );
        await settleOver(db, matchId, over, runs, points);
      } else if (hasPassed(over, lastBall)) {
        await settleOver(db, matchId, over, null, {}); // never bowled, so no points
      }
    }
  }

  const getLiveLeaderboard = () => findLeaderboard(db, {
    matchId, round: runner.getState().round, limit: LIVE_LEADERBOARD_SIZE,
  });

  async function announceLeaderboard() {
    const { round } = runner.getState();
    broadcast(matchId, { type: 'leaderboard', round, leaderboard: await getLiveLeaderboard() });
  }

  // One at a time, and never holding up the match: the runner does not wait.
  let queue = Promise.resolve();
  function inTurn(work) {
    queue = queue.then(work).catch((error) => {
      console.error('Prediction game:', error.message); // the next over tries again
    });
    return queue;
  }

  runner.events.on('ball', (ball) => {
    if (!endsOver(ball)) return;
    inTurn(async () => {
      await settleFinishedOvers();
      await announceLeaderboard();
    });
  });

  return {
    getLiveLeaderboard,
    catchUp: () => inTurn(settleFinishedOvers), // at startup
    whenIdle: () => queue,
  };
}

// The match has moved beyond this over without it being bowled.
function hasPassed({ round, innings }, lastBall) {
  if (round !== lastBall.round) return round < lastBall.round;
  if (innings !== lastBall.innings) return innings < lastBall.innings;
  return lastBall.score.inningsOver;
}
