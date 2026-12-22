// The computer opponent. It follows the same rules as a fan: one prediction per
// over, saved before the over starts, scored the same way.
import { seededRandom } from '../lib/seeded-random.js';
import { endsOver, nextOverOf } from '../../../shared/predictions.js';
import { chooseBucket, forecastWinner } from './forecast.js';
import { COMPUTER_ID, deleteOldComputerPredictions, savePrediction } from './store.js';

export function createComputer({ db, runner, broadcast }) {
  const { match } = runner;
  // The same ball gives the same random numbers, so two servers working this out
  // separately tell their fans the same percentage.
  const randomForThisBall = () => seededRandom(runner.getLastSeq());
  let forecast = null; // the latest estimate of who will win

  async function predictNextOver() {
    const state = runner.getState();
    const next = nextOverOf(state);
    if (!next) return;
    const bucket = await chooseBucket({ state, match, random: randomForThisBall() });
    await savePrediction(db, { userId: COMPUTER_ID, matchId: match.id, ...next, bucket });
  }

  async function updateForecast() {
    const state = runner.getState();
    if (state.result) return;
    forecast = {
      round: state.round,
      seq: runner.getLastSeq(), // so a fan can tell which moment it describes
      ...await forecastWinner({ state, match, random: randomForThisBall() }),
    };
    broadcast(match.id, { type: 'forecast', forecast });
  }

  let queue = Promise.resolve();
  function inTurn(work) {
    queue = queue.then(work).catch((error) => console.error('Computer:', error.message));
    return queue;
  }

  runner.events.on('ball', (ball) => {
    const startsOver = ball.ball === 1; // a repeat after a wide does no harm
    if (startsOver) inTurn(predictNextOver);
    if (ball.wicket || endsOver(ball)) inTurn(updateForecast);
    if (startsOver && ball.innings === 1 && ball.over === 0) {
      inTurn(() => deleteOldComputerPredictions(db, match.id, ball.round - 1));
    }
  });

  return {
    getForecast: () => forecast,
    wakeUp() {
      inTurn(predictNextOver);
      return inTurn(updateForecast);
    },
    whenIdle: () => queue,
  };
}
