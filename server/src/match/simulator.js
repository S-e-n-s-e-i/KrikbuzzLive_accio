// Decides what happens on the next ball. It reads the state but never changes
// it: the simulator says "he hit a four", and rules.js works out the score.
//
// `random` returns a number from 0 up to 1. Tests pass a repeatable one.
import { currentInnings } from '../../../shared/rules.js';

const BOUNDARY_METRES = 70;
const MAX_OVERS_PER_BOWLER = 4;

// Where shots go for a right-hander, in degrees. 0 is straight back over the
// bowler's head, positive is the off side, negative is the leg side.
const SHOTS = [
  { name: 'straight drive', angle: 0, spread: 12 },
  { name: 'cover drive', angle: 50, spread: 15 },
  { name: 'square cut', angle: 95, spread: 12 },
  { name: 'late cut', angle: 145, spread: 12 },
  { name: 'on drive', angle: -25, spread: 12 },
  { name: 'flick', angle: -65, spread: 15 },
  { name: 'pull', angle: -90, spread: 18 },
  { name: 'sweep', angle: -120, spread: 15, spinOnly: true },
];

export const SHOT_NAMES = SHOTS.map((shot) => shot.name);

// How far the ball travels in metres. A six must clear the boundary.
const DISTANCE = {
  0: [5, 30],
  1: [20, 60],
  2: [45, 66],
  3: [58, 69],
  4: [BOUNDARY_METRES, BOUNDARY_METRES],
  6: [BOUNDARY_METRES + 3, 98],
};

export const OUTCOMES = ['0', '1', '2', '3', '4', '6', 'wicket', 'wide', 'no-ball', 'bye', 'leg-bye'];

// Pass `outcome` to force one, which is how an admin can order a wicket.
export function simulateBall({ state, match, random, outcome }) {
  const innings = currentInnings(state);
  const battingTeam = match.teams.find((team) => team.name === innings.battingTeam);
  const bowlingTeam = match.teams.find((team) => team.name === innings.bowlingTeam);
  const batter = battingTeam.players.find((player) => player.name === innings.striker);
  const bowler = innings.bowler
    ? bowlingTeam.players.find((player) => player.name === innings.bowler)
    : chooseBowler(innings, bowlingTeam, random);

  const over = Math.floor(innings.legalBalls / 6);
  const chosen = outcome ?? pickWeighted(outcomeWeights(over, batter.bat), random);

  const ball = {
    round: state.round,
    innings: state.innings.length,
    over,
    ball: (innings.legalBalls % 6) + 1, // a wide is bowled again, so it shares its number
    batter: innings.striker,
    nonStriker: innings.nonStriker,
    bowler: bowler.name,
    runsBat: 0,
    extras: 0,
    extraType: null,
    wicket: null,
    shot: null,
  };

  if (chosen === 'wicket') {
    addWicket(ball, { batter, bowler, bowlingTeam, random });
  } else if (OUTCOMES.indexOf(chosen) < 6) {
    ball.runsBat = Number(chosen);
    // Some dot balls are left alone or missed, so there is no shot to draw.
    const missed = ball.runsBat === 0 && random() < 0.4;
    if (!missed) ball.shot = chooseShot(batter, bowler, DISTANCE[ball.runsBat], random);
  } else {
    ball.extraType = chosen;
    ball.extras = 1;
  }
  return ball;
}

// How likely each outcome is. Larger numbers are more likely; they need not add
// up to 100. Better batters score more and get out less.
function outcomeWeights(over, skill) {
  const isPowerplay = over < 6; // few fielders in the deep, so more fours
  const isDeath = over >= 15; // batters take risks at the end
  return {
    0: 42 - 14 * skill - (isDeath ? 8 : 0),
    1: 36,
    2: 7,
    3: 0.5,
    4: 4 + 9 * skill + (isPowerplay ? 3 : 0),
    6: 1 + 5 * skill + (isDeath ? 4 : 0),
    wicket: 8.5 - 5 * skill + (isDeath ? 2.5 : 0),
    wide: 3,
    'no-ball': 0.4,
    bye: 0.3,
    'leg-bye': 1,
  };
}

// Nobody bowls two overs in a row or more than four in total.
function chooseBowler(innings, bowlingTeam, random) {
  const oversLeft = {};
  for (const player of bowlingTeam.players) {
    if (!player.bowls || player.name === innings.previousBowler) continue;
    const bowled = innings.bowling.find((entry) => entry.name === player.name)?.legalBalls ?? 0;
    const left = MAX_OVERS_PER_BOWLER - bowled / 6;
    // Squared, so bowlers with more overs left are strongly preferred. Without
    // that, only the previous bowler might have overs left at the end.
    if (left > 0) oversLeft[player.name] = left ** 2;
  }
  const name = pickWeighted(oversLeft, random);
  return bowlingTeam.players.find((player) => player.name === name);
}

function addWicket(ball, { batter, bowler, bowlingTeam, random }) {
  const kind = pickWeighted(
    { caught: 60, bowled: 18, lbw: 11, 'run out': 7, stumped: bowler.bowls === 'spin' ? 8 : 0 },
    random,
  );
  const keeper = bowlingTeam.players.find((player) => player.keeper);
  const fielders = bowlingTeam.players.filter((player) => player !== bowler);
  let fielder = null;

  if (kind === 'stumped') fielder = keeper.name;
  if (kind === 'caught' || kind === 'run out') {
    fielder = fielders[Math.floor(random() * fielders.length)].name;
    // A catch by the keeper is behind the stumps, not out in the field.
    const caughtBehind = kind === 'caught' && fielder === keeper.name;
    if (!caughtBehind) ball.shot = chooseShot(batter, bowler, [15, 66], random);
  }

  const nonStrikerIsOut = kind === 'run out' && random() < 0.5;
  ball.wicket = {
    kind,
    player: nonStrikerIsOut ? ball.nonStriker : ball.batter,
    fielder,
  };
}

function chooseShot(batter, bowler, [nearest, farthest], random) {
  const possible = SHOTS.filter((shot) => !shot.spinOnly || bowler.bowls === 'spin');
  const shot = possible[Math.floor(random() * possible.length)];
  const angle = Math.round(shot.angle + (random() * 2 - 1) * shot.spread);
  return {
    name: shot.name,
    // Seen from above, a left-hander's shots are the mirror image.
    angle: batter.left ? -angle : angle,
    distance: Math.round(nearest + random() * (farthest - nearest)),
  };
}

// Picks one key, where a key with weight 6 is twice as likely as one with 3.
function pickWeighted(weights, random) {
  const entries = Object.entries(weights);
  const total = entries.reduce((sum, [, weight]) => sum + weight, 0);
  let remaining = random() * total;
  for (const [key, weight] of entries) {
    remaining -= weight;
    if (remaining < 0) return key;
  }
  return entries.at(-1)[0];
}
