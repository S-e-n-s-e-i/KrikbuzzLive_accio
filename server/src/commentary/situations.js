// A "situation" is a kind of ball, without names: "a pull for four off a spin
// bowler". There are fewer than 150 of them, so the AI can write lines for every
// one in a few calls, and each new ball picks a line for its situation.
import { SHOT_NAMES } from '../match/simulator.js';

const STYLES = ['pace', 'spin'];
const RUNS = { 0: 'no run', 1: 'a single', 2: 'two runs', 3: 'three runs', 4: 'four', 6: 'six' };
const EXTRAS = { wide: 'a wide', 'no-ball': 'a no-ball', bye: 'one bye', 'leg-bye': 'one leg-bye' };

// The key of the situation a ball belongs to.
export function situationOf(ball, style) {
  if (ball.wicket) {
    const { kind } = ball.wicket;
    if (kind === 'caught') return ball.shot ? `caught|${ball.shot.name}|${style}` : `caught behind|${style}`;
    return `${kind}|${style}`;
  }
  if (ball.extraType) return `${ball.extraType}|${style}`;
  return ball.shot ? `${ball.runsBat}|${ball.shot.name}|${style}` : `beaten|${style}`;
}

// Every situation, with a description for the AI and the blanks it may use. The
// most common ones come first, so they get their lines first.
export const SITUATIONS = [
  ...['1', '0', '4', '2', '6'].flatMap(forEachShot),
  ...STYLES.flatMap((style) => [
    situation(`beaten|${style}`, `{batter} misses or leaves the ball, no run, ${style} bowler`),
    situation(`bowled|${style}`, `{batter} is out bowled by {bowler}, a ${style} bowler`),
    situation(`lbw|${style}`, `{batter} is out leg before wicket to {bowler}, a ${style} bowler`),
    situation(`caught behind|${style}`, `{batter} is out caught behind by the keeper {fielder}, off {bowler}, a ${style} bowler`, true),
    situation(`run out|${style}`, `{out} is run out by {fielder}`, true),
    ...Object.entries(EXTRAS).map(([type, words]) =>
      situation(`${type}|${style}`, `${words} from {bowler} to {batter}, ${style} bowler`)),
  ]),
  situation('stumped|spin', '{batter} is out stumped by the keeper {fielder}, off {bowler}, a spin bowler', true),
  ...STYLES.flatMap((style) => shotsFor(style).map((shot) =>
    situation(`caught|${shot}|${style}`, `{batter} plays a ${shot} and is out, caught by {fielder}, off {bowler}, a ${style} bowler`, true))),
  ...forEachShot('3'),
];

function forEachShot(runs) {
  return STYLES.flatMap((style) => shotsFor(style).map((shot) =>
    situation(`${runs}|${shot}|${style}`, `{batter} plays a ${shot} for ${RUNS[runs]}, off {bowler}, a ${style} bowler`)));
}

function shotsFor(style) {
  return SHOT_NAMES.filter((shot) => shot !== 'sweep' || style === 'spin');
}

function situation(key, description, hasFielder = false) {
  const isRunOut = key.startsWith('run out');
  const blanks = isRunOut ? ['out', 'fielder'] : ['batter', 'bowler', ...(hasFielder ? ['fielder'] : [])];
  return { key, description, blanks };
}
