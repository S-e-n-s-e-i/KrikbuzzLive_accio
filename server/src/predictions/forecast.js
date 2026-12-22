// "What will probably happen?", answered by playing it out many times with the
// same simulator that runs the match, and counting how often each thing happens.
// Mathematicians call this the Monte Carlo method.
import {
  BUCKETS, bucketOf, endsOver, nextOverOf, pointsFor,
} from '../../../shared/predictions.js';
import { applyBall, prepareForNextBall, scoreOf } from '../../../shared/rules.js';
import { simulateBall } from '../match/simulator.js';

const GAMES_BETWEEN_PAUSES = 10;

function playOneBall(state, match, random) {
  const next = prepareForNextBall(state, match);
  const ball = simulateBall({ state: next, match, random });
  applyBall(next, ball);
  return { next, ball };
}

// Finishes the match `games` times. Returns how many times each result came up,
// for example { games: 200, wins: { 'Malabar Monsoon': 118, ... }, ties: 1 }.
export async function forecastWinner({ state, match, random, games = 200 }) {
  const wins = Object.fromEntries(match.teams.map((team) => [team.name, 0]));
  let ties = 0;
  for (let game = 0; game < games; game += 1) {
    let current = structuredClone(state);
    while (!current.result) current = playOneBall(current, match, random).next;
    const winner = match.teams.find((team) => current.result.startsWith(team.name));
    if (winner) wins[winner.name] += 1;
    else ties += 1;
    // This is the longest calculation on the server. Pausing often lets a live
    // ball go out in between, instead of making every fan wait for the answer.
    if (game % GAMES_BETWEEN_PAUSES === 0) await new Promise(setImmediate);
  }
  return { games, wins, ties };
}

// Plays the next over many times and picks the bucket worth the most points on
// average. That is not always the likeliest one, because a near miss earns 3.
export async function chooseBucket({ state, match, random, games = 200 }) {
  const target = nextOverOf(state);
  const seen = Object.fromEntries(BUCKETS.map((bucket) => [bucket, 0]));
  for (let game = 0; game < games; game += 1) {
    const runs = runsInOver(structuredClone(state), match, random, target);
    if (runs !== null) seen[bucketOf(runs)] += 1;
    if (game % GAMES_BETWEEN_PAUSES === 0) await new Promise(setImmediate);
  }
  const totalPoints = (bucket) =>
    BUCKETS.reduce((sum, actual) => sum + seen[actual] * pointsFor(bucket, actual), 0);
  return BUCKETS.toSorted((a, b) => totalPoints(b) - totalPoints(a))[0];
}

// Null if the innings ends before that over is reached.
function runsInOver(state, match, random, target) {
  let current = state;
  let runs = 0;
  for (;;) {
    const { next, ball } = playOneBall(current, match, random);
    current = next;
    const isTarget = ball.innings === target.innings && ball.over === target.over;
    if (isTarget) runs += ball.runsBat + ball.extras;
    if (isTarget && endsOver({ ...ball, score: scoreOf(current) })) return runs;
    const isPast = ball.innings > target.innings
      || (ball.innings === target.innings && ball.over > target.over);
    if (current.result || isPast) return null;
  }
}
