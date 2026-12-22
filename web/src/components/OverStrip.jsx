import { isSameOver } from '../../../shared/predictions.js';
import { isLegal } from '../../../shared/rules.js';
import { describeBall, markOf, toneOf } from '../../../shared/describe-ball.js';
import { BUCKET_WORDS } from '../predictions/PredictBar.jsx';

export function Mark({ ball }) {
  return (
    <span className={`mark mark-${toneOf(ball)}`} aria-label={describeBall(ball)} role="img">
      {markOf(ball)}
    </span>
  );
}

// The over in progress, in the boxes of a scorer's book. Wides and no-balls take
// an extra box, because they have to be bowled again.
export function OverStrip({ balls, picks }) {
  const last = balls.at(-1);
  if (!last) return null;
  const overBalls = balls.filter((ball) => ball.innings === last.innings && ball.over === last.over);
  const ballsToCome = 6 - overBalls.filter(isLegal).length;
  const runs = overBalls.reduce((sum, ball) => sum + ball.runs, 0);

  const myPick = picks.find((pick) => isSameOver(pick, last));

  return (
    <div className="over-strip">
      <h2 className="over-title">Over {last.over + 1}</h2>
      <ol className="over-boxes">
        {overBalls.map((ball) => <li key={ball.seq}><Mark ball={ball} /></li>)}
        {Array.from({ length: ballsToCome }, (_, index) => (
          <li key={`empty-${index}`} aria-hidden="true"><span className="mark mark-empty" /></li>
        ))}
      </ol>
      <p className="over-runs">
        <b>{runs}</b> {runs === 1 ? 'run' : 'runs'}
        {myPick && <span className="over-pick">You said {BUCKET_WORDS[myPick.bucket]}</span>}
      </p>
    </div>
  );
}
