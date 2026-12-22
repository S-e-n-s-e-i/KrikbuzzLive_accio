import { favouriteOf } from '../../../shared/forecast.js';
import { formatOvers, scoreOf } from '../../../shared/rules.js';

// Modelled on the painted boards at older Indian grounds, where someone hangs a
// numbered tin plate on a hook for every digit.
export function Scoreboard({ state, forecast }) {
  const score = scoreOf(state);
  const [overs, ballsBowled] = formatOvers(score.legalBalls).split('.');
  const summary = `${score.battingTeam} ${score.runs} for ${score.wickets} after ${score.overs} overs`;

  const favourite = forecast && !score.result && favouriteOf(forecast);

  return (
    <div className="board">
      <p className="sr-only">{summary}</p>
      <p className="board-team" aria-hidden="true">{score.battingTeam}</p>
      <div className="board-plates" aria-hidden="true">
        <Plates label="Runs" text={String(score.runs)} hooks={3} size="large" />
        <Plates label="Wickets" text={String(score.wickets)} hooks={1} size="large" />
        <div className="plate-group">
          <div className="plate-row">
            <PlateRow text={overs} hooks={2} />
            <span className="plate-point" />
            <PlateRow text={ballsBowled} hooks={1} />
          </div>
          <span className="plate-label">Overs</span>
        </div>
      </div>
      <p className="board-line">
        <span>{situation(score, state)}</span>
        {favourite && <span>{favourite.name} {favourite.percent}% to win</span>}
      </p>
    </div>
  );
}

function situation(score, state) {
  if (score.result) return score.result;
  if (score.inningsOver) return `${score.bowlingTeam} need ${score.runs + 1} to win`;
  if (score.target !== null) {
    const { runsNeeded, ballsLeft } = score;
    return `Need ${runsNeeded} from ${ballsLeft} ${ballsLeft === 1 ? 'ball' : 'balls'}, ${score.requiredRate} an over`;
  }
  const innings = state.innings[0];
  if (innings.legalBalls === 0) return `${score.battingTeam} are batting first`;
  return `Scoring at ${score.runRate} an over`;
}

function Plates({ label, text, hooks, size }) {
  return (
    <div className={`plate-group ${size === 'large' ? 'plate-group-large' : ''}`}>
      <div className="plate-row"><PlateRow text={text} hooks={hooks} /></div>
      <span className="plate-label">{label}</span>
    </div>
  );
}

// Digits fill from the right, and unused hooks on the left stay empty.
function PlateRow({ text, hooks }) {
  const digits = text.padStart(hooks, ' ').split('');
  return digits.map((digit, index) => {
    const placeFromRight = digits.length - index;
    return (
      <span className="hook" key={placeFromRight}>
        {/* A new key makes React hang a new plate, which plays the swing. Digits
            that did not change keep their key, so they stay still. */}
        {digit !== ' ' && <span className="plate" key={digit}>{digit}</span>}
      </span>
    );
  });
}
