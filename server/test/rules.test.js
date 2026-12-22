import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoMatch } from '../src/match/demo-match.js';
import {
  applyBall, currentInnings, newMatchState, prepareForNextBall, scorecardOf, scoreOf,
} from '../../shared/rules.js';
import { simulateBall } from '../src/match/simulator.js';
import { seededRandom } from './helpers.js';

const [malabar, deccan] = demoMatch.teams;
const [opener, partner, third] = malabar.players.map((player) => player.name);
const bowlers = deccan.players.filter((player) => player.bowls).map((player) => player.name);

// Bowls the given deliveries, taking the batters from the state like a real match.
function play(state, deliveries) {
  for (const delivery of deliveries) {
    const innings = currentInnings(state);
    applyBall(state, {
      over: Math.floor(innings.legalBalls / 6),
      batter: innings.striker,
      bowler: innings.bowler ?? bowlers[Math.floor(innings.legalBalls / 6) % 2],
      runsBat: 0, extras: 0, extraType: null, wicket: null,
      ...delivery,
    });
  }
  return currentInnings(state);
}
const start = () => newMatchState(demoMatch, 1);
const runs = (runsBat) => ({ runsBat });
const extra = (extraType, extras = 1) => ({ extraType, extras });

test('odd runs swap the batters, even runs do not', () => {
  assert.equal(play(start(), [runs(1)]).striker, partner);
  assert.equal(play(start(), [runs(2)]).striker, opener);
  assert.equal(play(start(), [runs(3)]).striker, partner);
  assert.equal(play(start(), [runs(4)]).striker, opener);
});

test('batters change ends after six legal balls', () => {
  const innings = play(start(), Array(6).fill(runs(0)));
  assert.equal(innings.striker, partner);
  assert.equal(innings.bowler, null);
  // A single off the last ball swaps twice, so the same batter keeps strike.
  assert.equal(play(start(), [...Array(5).fill(runs(0)), runs(1)]).striker, opener);
});

test('wides and no-balls add runs but do not count as balls of the over', () => {
  const state = start();
  const innings = play(state, [extra('wide'), extra('no-ball'), runs(4)]);
  const score = scoreOf(state);
  assert.equal(score.runs, 6);
  assert.equal(score.overs, '0.1');
  assert.equal(innings.striker, opener, 'the penalty run is not run, so nobody swaps');
  assert.equal(innings.batting[0].balls, 2, 'a no-ball counts as faced, a wide does not');
  assert.equal(innings.bowling[0].runs, 6, 'the bowler is charged for both');
});

test('byes and leg-byes go to the team, not to the batter or against the bowler', () => {
  const innings = play(start(), [extra('bye'), extra('leg-bye')]);
  assert.equal(innings.runs, 2);
  assert.equal(innings.batting[0].runs + innings.batting[1].runs, 0);
  assert.equal(innings.bowling[0].runs, 0);
  assert.equal(innings.legalBalls, 2);
});

test('a wicket brings in the next batter in the same place', () => {
  const caught = { wicket: { kind: 'caught', player: opener, fielder: 'Imran Qureshi' } };
  const innings = play(start(), [caught]);
  assert.equal(innings.wickets, 1);
  assert.equal(innings.striker, third);
  assert.equal(innings.nonStriker, partner);
  assert.equal(innings.bowling[0].wickets, 1);
  assert.deepEqual(innings.batting[0].out, {
    kind: 'caught', bowler: bowlers[0], fielder: 'Imran Qureshi',
  });
});

test('a run out is not credited to the bowler', () => {
  const runOut = { wicket: { kind: 'run out', player: partner, fielder: 'Imran Qureshi' } };
  const innings = play(start(), [runOut]);
  assert.equal(innings.wickets, 1);
  assert.equal(innings.bowling[0].wickets, 0);
  assert.equal(innings.nonStriker, third);
});

test('six balls with no runs off the bowler is a maiden', () => {
  const quiet = play(start(), [...Array(5).fill(runs(0)), extra('bye')]);
  assert.equal(quiet.bowling[0].maidens, 1);
  const withWide = play(start(), [extra('wide'), ...Array(6).fill(runs(0))]);
  assert.equal(withWide.bowling[0].maidens, 0);
});

test('run rate uses legal balls', () => {
  const state = start();
  assert.equal(scoreOf(state).runRate, 0);
  play(state, [runs(4), runs(4), extra('wide'), runs(1)]);
  assert.equal(scoreOf(state).runRate, 20); // 10 runs from 3 balls
});

test('the chase ends the moment the target is reached', () => {
  let state = start();
  play(state, [runs(6), ...Array(119).fill(runs(0))]);
  assert.equal(scoreOf(state).inningsOver, true);
  assert.equal(state.result, null);

  state = prepareForNextBall(state, demoMatch);
  assert.equal(scoreOf(state).target, 7);
  play(state, [runs(4)]);
  assert.equal(scoreOf(state).runsNeeded, 3);
  play(state, [runs(4)]);
  assert.equal(state.result, 'Deccan Comets won by 10 wickets');

  state = prepareForNextBall(state, demoMatch);
  assert.equal(state.round, 2);
  assert.equal(currentInnings(state).battingTeam, deccan.name, 'the other team bats first');
});

test('a defended total and equal scores give the right result', () => {
  const finishWith = (chaseRuns) => {
    let state = start();
    play(state, [runs(4), ...Array(119).fill(runs(0))]);
    state = prepareForNextBall(state, demoMatch);
    play(state, [runs(chaseRuns), ...Array(119).fill(runs(0))]);
    return state.result;
  };
  assert.equal(finishWith(3), 'Malabar Monsoon won by 1 run');
  assert.equal(finishWith(4), 'Match tied');
});

test('200 random matches never break a law of cricket', () => {
  const random = seededRandom(1);
  let state = start();
  let finished = 0;
  let previousOver = null;

  while (finished < 200) {
    state = prepareForNextBall(state, demoMatch);
    const ball = simulateBall({ state, match: demoMatch, random });
    applyBall(state, ball);

    const overId = `${ball.round}/${ball.innings}`;
    if (previousOver?.id === overId && previousOver.over !== ball.over) {
      assert.notEqual(ball.bowler, previousOver.bowler, 'nobody bowls two overs in a row');
    }
    if (previousOver?.id === overId && previousOver.over === ball.over) {
      assert.equal(ball.bowler, previousOver.bowler, 'one bowler finishes the over');
    }
    previousOver = { id: overId, over: ball.over, bowler: ball.bowler };
    if (!state.result) continue;
    finished += 1;

    for (const innings of scorecardOf(state)) {
      const sum = (list, key) => list.reduce((total, entry) => total + entry[key], 0);
      const { wide, 'no-ball': noBall, bye, 'leg-bye': legBye } = innings.extras;
      const batterRuns = sum(innings.batting, 'runs');
      assert.equal(batterRuns + wide + noBall + bye + legBye, innings.runs);
      assert.equal(sum(innings.bowling, 'runs') + bye + legBye, innings.runs);
      assert.equal(innings.overRuns.reduce((a, b) => a + b, 0), innings.runs);
      assert.equal(innings.batting.filter((batter) => batter.out).length, innings.wickets);
      assert.ok(innings.wickets <= 10);
      assert.ok(innings.bowling.every((bowler) => Number(bowler.overs) <= 4));
    }
  }
});
