import {
  BUCKETS, bucketOf, isFinished, isSameOver, nextOverOf, pointsFor,
} from '../../../shared/predictions.js';
import { currentInnings } from '../../../shared/rules.js';

export const BUCKET_WORDS = { '0-5': '0 to 5', '6-10': '6 to 10', '11+': '11 or more' };

export function PredictBar({ state, game, onPredict }) {
  const { picks, error } = game;
  const next = nextOverOf(state);
  const myPick = next && picks.mine.find((pick) => isSameOver(pick, next));
  const computerPick = next && picks.computer.find((pick) => isSameOver(pick, next));

  return (
    <section className="predict" aria-label="Predict the next over">
      <div className="predict-head">
        <h2>{next ? `Runs in over ${next.over + 1}?` : 'Last over of the match'}</h2>
        <p>{next ? closingText(state) : 'Predictions open again with the next match'}</p>
      </div>
      {next && (
        <div className="predict-buttons">
          {BUCKETS.map((bucket) => (
            <button
              key={bucket}
              type="button"
              disabled={Boolean(myPick)}
              aria-pressed={myPick?.bucket === bucket}
              onClick={() => onPredict(next, bucket)}
            >
              {BUCKET_WORDS[bucket]}
              <span className="predict-who">
                {[myPick?.bucket === bucket && 'You', computerPick?.bucket === bucket && 'Computer']
                  .filter(Boolean).join(' and ')}
              </span>
            </button>
          ))}
        </div>
      )}
      {error && <p className="form-error" role="alert">{error}</p>}
      <LastResult state={state} picks={picks} />
    </section>
  );
}

function closingText(state) {
  const innings = currentInnings(state);
  const isBetweenOvers = innings.bowler === null;
  if (isBetweenOvers) return 'Closes any moment';
  const balls = 6 - (innings.legalBalls % 6);
  return `Closes in ${balls} ${balls === 1 ? 'ball' : 'balls'}`;
}

// How my prediction for the over that just ended turned out. The browser works
// this out with the same rules as the server, so it appears with the last ball.
function LastResult({ state, picks }) {
  const mine = picks.mine.filter((pick) => isFinished(state, pick)).at(-1);
  if (!mine) return null;
  const runs = state.innings[mine.innings - 1].overRuns[mine.over];
  const points = pointsFor(mine.bucket, bucketOf(runs));
  const computer = picks.computer.find((pick) => isSameOver(pick, mine));
  const computerPoints = computer && pointsFor(computer.bucket, bucketOf(runs));
  return (
    <p className="predict-result" role="status">
      Over {mine.over + 1} went for {runs}. <b>You get {points} points</b>
      {computer && `, the computer gets ${computerPoints}`}.
    </p>
  );
}
