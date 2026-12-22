// Everything the app can say about the match, as sentences with exact numbers.
// Ordinary code works these out from the stored balls. The AI may choose and
// rephrase them, but it never calculates anything itself.
import { describeBall, describeDismissal } from '../../../shared/describe-ball.js';
import { favouriteOf } from '../../../shared/forecast.js';
import { formatOvers, isLegal, scorecardOf, scoreOf } from '../../../shared/rules.js';

const plural = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const listOf = (items) => (items.length <= 1
  ? items.join('')
  : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`);
const ORDINALS = ['first', 'second'];

// Returns [{ id, text }]. `balls` are all balls of the current round.
export function buildFacts({ match, state, balls, forecast, previousResult }) {
  const facts = [];
  const add = (id, text) => { if (text) facts.push({ id, text }); };
  const card = scorecardOf(state);
  const score = scoreOf(state);
  const last = balls.at(-1);

  add('teams', `${match.title} is a match of ${match.oversPerInnings} overs a side.`);
  add('score', `${score.battingTeam} are ${score.runs} for ${score.wickets} after ${score.overs} overs in the ${ORDINALS[score.innings - 1]} innings.`);
  add('run_rate', `${score.battingTeam} are scoring at ${score.runRate} runs an over.`);
  if (score.target !== null) {
    add('target', `The target is ${score.target}. ${score.battingTeam} need ${plural(score.runsNeeded, 'run')} from ${plural(score.ballsLeft, 'ball')}, which is ${score.requiredRate} an over.`);
  } else {
    add('target', `There is no target yet, because it is the first innings. ${plural(score.ballsLeft, 'ball')} of it are left.`);
  }
  add('result', state.result && `${state.result}.`);
  add('previous_result', previousResult && `In the match before this one, ${previousResult}.`);
  if (forecast && !state.result) {
    const favourite = favouriteOf(forecast);
    add('forecast', `The computer played out the rest of this match ${forecast.games} times, and ${favourite.name} won ${favourite.percent}% of them.`);
  }

  addBestPlayers(add, card, balls);
  addRightNow(add, { state, balls, last });
  card.forEach((innings, index) => {
    addInnings(add, innings, index + 1, balls.filter((ball) => ball.innings === index + 1));
  });
  addWhoHasNotPlayed(add, match, card);
  if (card.length === 2) addComparison(add, card, balls, score);
  return facts;
}

function addBestPlayers(add, card, balls) {
  const batters = card.flatMap((innings) =>
    innings.batting.map((batter) => ({ ...batter, team: innings.battingTeam })));
  const bowlers = card.flatMap((innings) =>
    innings.bowling.map((bowler) => ({ ...bowler, team: innings.bowlingTeam })));

  // Everyone who shares the best value, so that a tie is reported as a tie.
  const best = (players, value) => {
    const highest = Math.max(...players.map(value));
    return players.filter((player) => value(player) === highest);
  };
  const nameOf = (player) => `${player.name} (${player.team})`;

  const topScorers = best(batters, (batter) => batter.runs);
  if (topScorers[0]?.runs > 0) {
    add('top_scorer', topScorers.length === 1
      ? `${nameOf(topScorers[0])} is the top scorer with ${plural(topScorers[0].runs, 'run')} from ${plural(topScorers[0].balls, 'ball')}.`
      : `${listOf(topScorers.map(nameOf))} are the joint top scorers with ${plural(topScorers[0].runs, 'run')} each.`);
  } else add('top_scorer', 'Nobody has scored a run yet.');

  const topBowlers = best(bowlers, (bowler) => bowler.wickets);
  if (topBowlers[0]?.wickets > 0) {
    add('most_wickets', topBowlers.length === 1
      ? `${nameOf(topBowlers[0])} has the most wickets, with ${topBowlers[0].wickets} for ${plural(topBowlers[0].runs, 'run')} in ${topBowlers[0].overs} overs.`
      : `${listOf(topBowlers.map(nameOf))} have the most wickets, with ${topBowlers[0].wickets} each.`);
  } else add('most_wickets', 'No bowler has taken a wicket yet.');

  for (const [id, key, word] of [['most_sixes', 'sixes', 'six'], ['most_fours', 'fours', 'four']]) {
    const top = best(batters, (batter) => batter[key]);
    const count = top[0]?.[key] ?? 0;
    const words = `${count} ${count === 1 ? word : key}`;
    if (count === 0) add(id, `Nobody has hit a ${word} yet.`);
    else add(id, `${listOf(top.map(nameOf))} ${top.length === 1 ? 'has' : 'have'} hit the most ${key}, with ${words}${top.length === 1 ? '' : ' each'}.`);
  }

  // Counted here, so that the AI never has to compare players itself.
  const dotsBy = new Map();
  for (const ball of balls) {
    if (isLegal(ball) && ball.runs === 0) dotsBy.set(ball.bowler, (dotsBy.get(ball.bowler) ?? 0) + 1);
  }
  for (const [id, players, value, words] of [
    ['most_dot_balls', bowlers, (bowler) => dotsBy.get(bowler.name) ?? 0, (count) => `bowled the most dot balls: ${count}`],
    ['most_runs_given', bowlers, (bowler) => bowler.runs, (count) => `given away the most runs: ${count}`],
    ['most_balls_faced', batters, (batter) => batter.balls, (count) => `faced the most balls: ${count}`],
  ]) {
    const top = best(players, value);
    if (top.length > 0) add(id, `${listOf(top.map(nameOf))} ${top.length === 1 ? 'has' : 'have'} ${words(value(top[0]))}.`);
  }
  const stands = [1, 2].flatMap((innings) => partnerships(balls.filter((ball) => ball.innings === innings)));
  if (stands.length > 0) {
    const top = stands.reduce((most, stand) => (stand.runs > most.runs ? stand : most));
    add('best_partnership', `The biggest partnership of the match so far is ${plural(top.runs, 'run')} from ${plural(top.balls, 'ball')}, by ${listOf(top.players)}.`);
  }

  const settled = batters.filter((batter) => batter.balls >= 10);
  if (settled.length > 0) {
    const [fastest] = best(settled, (batter) => batter.strikeRate);
    add('best_strike_rate', `${nameOf(fastest)} has the best strike rate of batters who faced 10 balls or more: ${fastest.strikeRate}.`);
  }
  const regular = bowlers.filter((bowler) => Number(bowler.overs) >= 2);
  if (regular.length > 0) {
    const [tightest] = best(regular, (bowler) => -bowler.economy);
    add('best_economy', `${nameOf(tightest)} has the best economy of bowlers with 2 overs or more: ${tightest.economy} runs an over.`);
  }
}

function addRightNow(add, { state, balls, last }) {
  const innings = state.innings.at(-1);
  const atCrease = [innings.striker, innings.nonStriker].filter(Boolean)
    .map((name) => innings.batting.find((batter) => batter.name === name));
  add('batting_now', `${listOf(atCrease.map((batter) => `${batter.name} (${batter.runs} from ${plural(batter.balls, 'ball')})`))} ${atCrease.length === 1 ? 'is' : 'are'} batting.${innings.striker ? ` ${innings.striker} is on strike.` : ''}`);
  add('bowling_now', innings.bowler
    ? `${innings.bowler} is bowling.`
    : `It is between overs. ${innings.previousBowler ?? 'Nobody'} bowled the last one.`);
  if (!last) return;

  add('last_ball', `Last ball, ${last.bowler} to ${last.batter}: ${describeBall(last)}.`);
  const over = balls.filter((ball) => ball.innings === last.innings && ball.over === last.over);
  add('this_over', `Over ${last.over + 1} has ${plural(sumRuns(over), 'run')} from ${plural(over.length, 'delivery').replace('deliverys', 'deliveries')} so far.`);

  const lastOut = innings.fallOfWickets.at(-1);
  if (lastOut) {
    const batter = innings.batting.find(({ name }) => name === lastOut.player);
    add('last_wicket', `The last wicket was ${lastOut.player}, ${describeDismissal(batter.out)}, for ${plural(batter.runs, 'run')} from ${plural(batter.balls, 'ball')}. The score was ${lastOut.runs} for ${lastOut.wickets} after ${lastOut.overs} overs.`);
  } else add('last_wicket', `No wicket has fallen in the ${ORDINALS[state.innings.length - 1]} innings.`);
}

function addInnings(add, innings, number, balls) {
  const id = (name) => `innings${number}_${name}`;
  const when = `in the ${ORDINALS[number - 1]} innings`;

  add(id('score'), `${innings.battingTeam} ${when}: ${innings.runs} for ${innings.wickets} in ${innings.overs} overs, ${innings.runRate} an over.`);
  for (const batter of innings.batting) {
    add(id(`batter_${batter.name}`), `${batter.name} (${innings.battingTeam}) has ${plural(batter.runs, 'run')} from ${plural(batter.balls, 'ball')}, with ${plural(batter.fours, 'four')} and ${batter.sixes} ${batter.sixes === 1 ? 'six' : 'sixes'}, strike rate ${batter.strikeRate}, ${describeDismissal(batter.out)}.`);
  }
  for (const bowler of innings.bowling) {
    const dots = balls.filter((ball) => ball.bowler === bowler.name && isLegal(ball) && ball.runs === 0).length;
    add(id(`bowler_${bowler.name}`), `${bowler.name} (${innings.bowlingTeam}) has ${plural(bowler.wickets, 'wicket')} for ${plural(bowler.runs, 'run')} in ${bowler.overs} overs, with ${plural(bowler.maidens, 'maiden')} and ${plural(dots, 'dot ball')}, economy ${bowler.economy}.`);
  }
  if (balls.length === 0) return;

  const { wide, 'no-ball': noBall, bye, 'leg-bye': legBye } = innings.extras;
  add(id('extras'), `${innings.battingTeam} got ${plural(wide + noBall + bye + legBye, 'extra')} ${when}: ${wide} from wides, ${noBall} from no-balls, ${bye} from byes and ${legBye} from leg-byes.`);
  const count = (test) => balls.filter(test).length;
  add(id('boundaries'), `${innings.battingTeam} hit ${plural(count((ball) => ball.runsBat === 4), 'four')} and ${count((ball) => ball.runsBat === 6)} sixes ${when}, and played ${plural(count((ball) => isLegal(ball) && ball.runs === 0), 'dot ball')}.`);
  add(id('over_by_over'), `Runs in each over ${when}: ${innings.overRuns.map((runs, over) => `over ${over + 1} went for ${runs}`).join(', ')}.`);

  const most = Math.max(...innings.overRuns);
  const bigOver = innings.overRuns.indexOf(most);
  const bigOverBowler = balls.find((ball) => ball.over === bigOver).bowler;
  add(id('biggest_over'), `The most expensive over ${when} was over ${bigOver + 1}, bowled by ${bigOverBowler}, which went for ${plural(most, 'run')}.`);

  for (const [name, from, to] of [['first six overs', 0, 5], ['middle overs, 7 to 15', 6, 14], ['last five overs, 16 to 20', 15, 19]]) {
    const phase = balls.filter((ball) => ball.over >= from && ball.over <= to);
    if (phase.length > 0) {
      add(id(`phase_${from}`), `${innings.battingTeam} made ${plural(sumRuns(phase), 'run')} for ${plural(phase.filter((ball) => ball.wicket).length, 'wicket')} in the ${name}${phase.at(-1).over < to ? ' so far' : ''}.`);
    }
  }

  const stands = partnerships(balls);
  const bestStand = stands.reduce((best, stand) => (stand.runs > best.runs ? stand : best));
  const describeStand = ({ players, runs, balls: faced }) => `${listOf(players)} put on ${plural(runs, 'run')} from ${plural(faced, 'ball')}`;
  add(id('best_partnership'), `The biggest partnership ${when}: ${describeStand(bestStand)}.`);
  add(id('latest_partnership'), `The latest partnership ${when}: ${describeStand(stands.at(-1))}.`);

  const sixes = balls.filter((ball) => ball.runsBat === 6);
  if (sixes.length > 0) {
    const longest = sixes.reduce((best, ball) => (ball.shot.distance > best.shot.distance ? ball : best));
    add(id('longest_six'), `The longest six ${when} was ${longest.shot.distance} metres, a ${longest.shot.name} by ${longest.batter}.`);
  }
  if (innings.fallOfWickets.length > 0) {
    add(id('fall_of_wickets'), `Wickets fell ${when} at ${innings.fallOfWickets.map((wicket) => `${wicket.runs} (${wicket.player}, ${wicket.overs} overs)`).join(', ')}.`);
  }
}

function addWhoHasNotPlayed(add, match, card) {
  for (const team of match.teams) {
    const batted = card.find((innings) => innings.battingTeam === team.name)?.batting ?? [];
    const waiting = team.players.filter(({ name }) => !batted.some((batter) => batter.name === name));
    if (waiting.length > 0) {
      add(`yet_to_bat_${team.shortName}`, `Not batted yet for ${team.name}: ${listOf(waiting.map(({ name }) => name))}.`);
    }
  }
}

// How the two teams compare after the same number of balls.
function addComparison(add, card, balls, score) {
  const firstInnings = balls.filter((ball) => ball.innings === 1 && ball.score.legalBalls <= score.legalBalls);
  const then = firstInnings.at(-1)?.score;
  if (!then || then.legalBalls !== score.legalBalls) return;
  add('same_stage', `After ${formatOvers(score.legalBalls)} overs, ${card[0].battingTeam} were ${then.runs} for ${then.wickets}. ${card[1].battingTeam} are ${score.runs} for ${score.wickets} at the same stage.`);
}

const sumRuns = (balls) => balls.reduce((sum, ball) => sum + ball.runs, 0);

function partnerships(balls) {
  const stands = [];
  let current = null;
  for (const ball of balls) {
    current ??= { players: [ball.batter, ball.nonStriker], runs: 0, balls: 0 };
    if (stands.at(-1) !== current) stands.push(current);
    current.runs += ball.runs;
    current.balls += isLegal(ball) ? 1 : 0;
    if (ball.wicket) current = null;
  }
  return stands;
}
