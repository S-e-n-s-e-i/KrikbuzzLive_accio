import { useState } from 'react';
import { bowlerToBatter, describeBall, formatScore } from '../../../shared/describe-ball.js';
import { Mark } from './OverStrip.jsx';

const OVERS_AT_FIRST = 4;

export function BallFeed({ balls }) {
  const [oversToShow, setOversToShow] = useState(OVERS_AT_FIRST);
  if (balls.length === 0) {
    return <p className="empty">No balls yet. The first one is seconds away.</p>;
  }
  const overs = groupByOver(balls);

  return (
    <>
      <ol className="feed">
        {overs.slice(0, oversToShow).map((over) => <Over key={over.id} over={over} />)}
      </ol>
      {overs.length > oversToShow && (
        <button type="button" className="quiet-button" onClick={() => setOversToShow(oversToShow + 8)}>
          Show earlier overs
        </button>
      )}
    </>
  );
}

// Newest over first, and newest ball first inside each over.
function groupByOver(balls) {
  const overs = [];
  for (const ball of balls) {
    const id = `${ball.innings}-${ball.over}`;
    if (overs[0]?.id !== id) overs.unshift({ id, number: ball.over + 1, balls: [] });
    overs[0].balls.unshift(ball);
  }
  return overs;
}

function Over({ over }) {
  const { score } = over.balls[0]; // the latest ball carries the latest score
  const runs = over.balls.reduce((sum, ball) => sum + ball.runs, 0);
  return (
    <li>
      <div className="feed-over">
        <h3>Over {over.number}</h3>
        <span>{runs} {runs === 1 ? 'run' : 'runs'}</span>
        <span className="feed-score">{score.battingTeam} {formatScore(score)}</span>
      </div>
      <ol>
        {over.balls.map((ball) => (
          <li key={ball.seq} className="feed-ball">
            <span className="feed-number">{ball.over}.{ball.ball}</span>
            <Mark ball={ball} />
            <div>
              <p className="feed-who">{bowlerToBatter(ball)}</p>
              <p>{ball.commentary ?? describeBall(ball)}</p>
            </div>
          </li>
        ))}
      </ol>
    </li>
  );
}
