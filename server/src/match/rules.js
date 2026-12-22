// The laws of cricket, as far as this app needs them. Nothing here knows about
// the database, the network or the clock: a state and a ball go in, and the
// state is updated. That makes the scoring easy to test and to trust.
//
// The same applyBall runs for a new ball and when rebuilding after a restart,
// so there is only one place where a score is ever calculated.

const WICKETS_PER_INNINGS = 10;

export function newMatchState(match, round) {
  // The team batting first alternates each time the match loops.
  const battingFirst = (round - 1) % 2;
  return {
    round,
    innings: [newInnings(match, battingFirst, null)],
    result: null,
  };
}

function newInnings(match, battingTeam, target) {
  const batting = match.teams[battingTeam];
  const bowling = match.teams[1 - battingTeam];
  const [striker, nonStriker] = batting.players;
  return {
    battingTeam: batting.name,
    bowlingTeam: bowling.name,
    battingOrder: batting.players.map((player) => player.name),
    maxLegalBalls: match.oversPerInnings * 6,
    target, // runs needed to win, only in the second innings
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    striker: striker.name,
    nonStriker: nonStriker.name,
    bowler: null, // null between overs: nobody has been given the ball yet
    previousBowler: null,
    batting: [newBatter(striker.name), newBatter(nonStriker.name)],
    bowling: [],
    extras: { wide: 0, 'no-ball': 0, bye: 0, 'leg-bye': 0 },
    overRuns: [], // total runs in each over, which decides predictions
    fallOfWickets: [],
  };
}

const newBatter = (name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: null });
const newBowler = (name) => ({ name, legalBalls: 0, runs: 0, wickets: 0, maidens: 0, runsThisOver: 0 });

export const currentInnings = (state) => state.innings.at(-1);

export function isInningsOver(innings) {
  return (
    innings.wickets === WICKETS_PER_INNINGS ||
    innings.legalBalls === innings.maxLegalBalls ||
    (innings.target !== null && innings.runs >= innings.target)
  );
}

// Moves the match on if the last ball finished an innings or the whole match.
// Returns the state to use for the next ball.
export function prepareForNextBall(state, match) {
  if (state.result) return newMatchState(match, state.round + 1);

  const innings = currentInnings(state);
  if (isInningsOver(innings)) {
    const chasingTeam = match.teams.findIndex((team) => team.name === innings.bowlingTeam);
    state.innings.push(newInnings(match, chasingTeam, innings.runs + 1));
  }
  return state;
}

// Wides and no-balls must be bowled again, so they do not count towards the over.
export const isLegal = (ball) => ball.extraType !== 'wide' && ball.extraType !== 'no-ball';

// Updates `state` with one delivery.
export function applyBall(state, ball) {
  const innings = currentInnings(state);
  const batter = innings.batting.find((entry) => entry.name === ball.batter);
  let bowler = innings.bowling.find((entry) => entry.name === ball.bowler);
  if (!bowler) {
    bowler = newBowler(ball.bowler);
    innings.bowling.push(bowler);
  }
  innings.bowler = ball.bowler;

  const legal = isLegal(ball);
  const total = ball.runsBat + ball.extras;

  // Team
  innings.runs += total;
  if (ball.extraType) innings.extras[ball.extraType] += ball.extras;
  innings.overRuns[ball.over] = (innings.overRuns[ball.over] ?? 0) + total;

  // Batter. A wide is not a ball faced, but a no-ball is.
  batter.runs += ball.runsBat;
  if (ball.extraType !== 'wide') batter.balls += 1;
  if (ball.runsBat === 4) batter.fours += 1;
  if (ball.runsBat === 6) batter.sixes += 1;

  // Bowler. Byes and leg-byes are not the bowler's fault.
  const runsAgainstBowler = legal ? ball.runsBat : total;
  bowler.runs += runsAgainstBowler;
  bowler.runsThisOver += runsAgainstBowler;

  if (legal) {
    innings.legalBalls += 1;
    bowler.legalBalls += 1;
  }

  // An odd number of runs actually run leaves the batters at opposite ends.
  // The one-run penalty for a wide or no-ball is given, not run.
  const runsRun = legal ? total : total - 1;
  if (runsRun % 2 === 1) changeEnds(innings);

  if (ball.wicket) applyWicket(innings, bowler, ball);

  const overIsComplete = legal && innings.legalBalls % 6 === 0;
  if (overIsComplete) {
    if (bowler.runsThisOver === 0) bowler.maidens += 1;
    bowler.runsThisOver = 0;
    innings.previousBowler = innings.bowler;
    innings.bowler = null;
    changeEnds(innings); // the next over is bowled from the other end
  }

  if (state.innings.length === 2 && isInningsOver(innings)) {
    state.result = describeResult(innings);
  }
}

function changeEnds(innings) {
  [innings.striker, innings.nonStriker] = [innings.nonStriker, innings.striker];
}

function applyWicket(innings, bowler, { wicket, bowler: bowlerName }) {
  innings.wickets += 1;
  // A run out is the fielders' work, so the bowler gets no credit.
  if (wicket.kind !== 'run out') bowler.wickets += 1;

  const batter = innings.batting.find((entry) => entry.name === wicket.player);
  batter.out = { kind: wicket.kind, bowler: bowlerName, fielder: wicket.fielder };
  innings.fallOfWickets.push({
    player: wicket.player,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
  });

  // The next batter takes the empty place, or null when nobody is left.
  const next = innings.battingOrder[innings.batting.length] ?? null;
  if (next) innings.batting.push(newBatter(next));
  if (innings.striker === wicket.player) innings.striker = next;
  else innings.nonStriker = next;
}

function describeResult(chase) {
  if (chase.runs >= chase.target) {
    const wicketsLeft = WICKETS_PER_INNINGS - chase.wickets;
    return `${chase.battingTeam} won by ${count(wicketsLeft, 'wicket')}`;
  }
  const margin = chase.target - 1 - chase.runs;
  return margin === 0 ? 'Match tied' : `${chase.bowlingTeam} won by ${count(margin, 'run')}`;
}

const count = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;

// 75 legal balls is 12 overs and 3 balls, written "12.3".
export const formatOvers = (legalBalls) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

const perOver = (runs, legalBalls) =>
  legalBalls === 0 ? 0 : Math.round((runs * 6 * 100) / legalBalls) / 100;

// The scoreboard. It is attached to every ball, so a fan who receives only the
// latest ball still sees the right score.
export function scoreOf(state) {
  const innings = currentInnings(state);
  const isChase = innings.target !== null;
  const ballsLeft = innings.maxLegalBalls - innings.legalBalls;
  const runsNeeded = isChase ? Math.max(0, innings.target - innings.runs) : null;
  return {
    innings: state.innings.length,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    legalBalls: innings.legalBalls,
    overs: formatOvers(innings.legalBalls),
    runRate: perOver(innings.runs, innings.legalBalls),
    target: innings.target,
    runsNeeded,
    ballsLeft,
    requiredRate: isChase ? perOver(runsNeeded, ballsLeft) : null,
    inningsOver: isInningsOver(innings),
    result: state.result,
  };
}

// The full scorecard for both innings.
export function scorecardOf(state) {
  return state.innings.map((innings) => ({
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    overs: formatOvers(innings.legalBalls),
    runRate: perOver(innings.runs, innings.legalBalls),
    target: innings.target,
    striker: innings.striker,
    nonStriker: innings.nonStriker,
    batting: innings.batting.map((batter) => ({
      ...batter,
      strikeRate: batter.balls === 0 ? 0 : Math.round((batter.runs * 1000) / batter.balls) / 10,
    })),
    yetToBat: innings.battingOrder.slice(innings.batting.length),
    bowling: innings.bowling.map(({ runsThisOver, legalBalls, ...bowler }) => ({
      ...bowler,
      overs: formatOvers(legalBalls),
      economy: perOver(bowler.runs, legalBalls),
    })),
    extras: innings.extras,
    fallOfWickets: innings.fallOfWickets,
    overRuns: innings.overRuns,
  }));
}
