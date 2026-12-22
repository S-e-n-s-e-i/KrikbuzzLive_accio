// The rules of the prediction game. Like rules.js, this runs on the server and
// in the browser, so both agree on what a prediction is worth.
import { currentInnings, isInningsOver, isLegal } from './rules.js';

export const BUCKETS = ['0-5', '6-10', '11+'];
export const POINTS_EXACT = 10;
export const POINTS_NEXT_DOOR = 3;

export function bucketOf(runs) {
  if (runs <= 5) return '0-5';
  return runs <= 10 ? '6-10' : '11+';
}

export function pointsFor(bucket, actualBucket) {
  const bucketsAway = Math.abs(BUCKETS.indexOf(bucket) - BUCKETS.indexOf(actualBucket));
  if (bucketsAway === 0) return POINTS_EXACT;
  return bucketsAway === 1 ? POINTS_NEXT_DOOR : 0;
}

// An over ends with its sixth legal ball, or early if the innings ends.
export const endsOver = (ball) =>
  (isLegal(ball) && ball.score.legalBalls % 6 === 0) || ball.score.inningsOver;

// Which over can be predicted next, as { round, innings, over }. Null during the
// last over of the match, when there is no next over.
export function nextOverOf(state) {
  if (state.result) return { round: state.round + 1, innings: 1, over: 0 };
  const innings = currentInnings(state);
  const over = innings.overRuns.length; // overs already started, counting from 0
  if (!isInningsOver(innings) && over < innings.maxLegalBalls / 6) {
    return { round: state.round, innings: state.innings.length, over };
  }
  return state.innings.length === 1 ? { round: state.round, innings: 2, over: 0 } : null;
}

// True once the first ball of that over has been bowled, or if it never will be.
export function isLocked(state, { round, innings, over }) {
  if (round !== state.round) return round < state.round;
  if (innings !== state.innings.length) return innings < state.innings.length;
  const current = currentInnings(state);
  return over < current.overRuns.length || isInningsOver(current);
}

// True once every ball of that over has been bowled.
export function isFinished(state, { round, innings, over }) {
  const played = round === state.round && state.innings[innings - 1];
  if (!played || over >= played.overRuns.length) return false;
  return played.legalBalls >= (over + 1) * 6 || isInningsOver(played);
}

export const isSameOver = (a, b) =>
  a.round === b.round && a.innings === b.innings && a.over === b.over;
