// Turns a ball into words, using only the facts in it.

export const lastName = (name) => name.split(' ').at(-1);

const EXTRA_NAMES = { wide: 'Wide', 'no-ball': 'No-ball', bye: 'Bye', 'leg-bye': 'Leg-bye' };
const EXTRA_MARKS = { wide: 'wd', 'no-ball': 'nb', bye: 'b', 'leg-bye': 'lb' };
const RUN_WORDS = { 0: 'no run', 1: 'one run', 2: 'two runs', 3: 'three runs', 4: 'four', 6: 'six' };

const capitalise = (text) => text[0].toUpperCase() + text.slice(1);

export function describeWicket({ kind, player, fielder }) {
  const name = lastName(player);
  switch (kind) {
    case 'caught': return `${name} is caught by ${lastName(fielder)}`;
    case 'stumped': return `${name} is stumped by ${lastName(fielder)}`;
    case 'run out': return `${name} is run out by ${lastName(fielder)}`;
    case 'lbw': return `${name} is out leg before wicket`;
    default: return `${name} is bowled`;
  }
}

export function describeBall(ball) {
  if (ball.wicket) return describeWicket(ball.wicket);
  if (ball.extraType) return EXTRA_NAMES[ball.extraType];
  if (!ball.shot) return 'No run';
  const joiner = ball.runsBat === 0 ? ',' : ' for';
  return `${capitalise(ball.shot.name)}${joiner} ${RUN_WORDS[ball.runsBat]}`;
}

export const bowlerToBatter = (ball) => `${lastName(ball.bowler)} to ${lastName(ball.batter)}`;

// Ten wickets down is written "170 all out", not "170/10".
export const formatScore = ({ runs, wickets }) => (wickets === 10 ? `${runs} all out` : `${runs}/${wickets}`);

// The mark a scorer would write in the book.
export function markOf(ball) {
  if (ball.wicket) return 'W';
  if (ball.extraType) return EXTRA_MARKS[ball.extraType];
  return ball.runsBat === 0 ? '•' : String(ball.runsBat);
}

// Decides the colour: wickets red, boundaries yellow, everything else plain.
export function toneOf(ball) {
  if (ball.wicket) return 'wicket';
  if (ball.runsBat >= 4) return 'boundary';
  return 'plain';
}

// How a batter got out, as written on a scorecard.
export function describeDismissal(out) {
  if (!out) return 'not out';
  const bowler = lastName(out.bowler);
  const fielder = out.fielder && lastName(out.fielder);
  switch (out.kind) {
    case 'caught': return `c ${fielder} b ${bowler}`;
    case 'stumped': return `st ${fielder} b ${bowler}`;
    case 'run out': return `run out (${fielder})`;
    case 'lbw': return `lbw b ${bowler}`;
    default: return `b ${bowler}`;
  }
}
