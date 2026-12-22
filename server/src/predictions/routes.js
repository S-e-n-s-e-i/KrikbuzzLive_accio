import { Router } from 'express';
import { BUCKETS, isLocked, isSameOver } from '../../../shared/predictions.js';
import { HttpError } from '../lib/http-error.js';
import { COMPUTER_ID, findLeaderboard, findPredictions, savePrediction } from './store.js';

// `features` is a Map from match id to everything set up for it in match/setup.js.
export function createPredictionRouter({ db, auth, features }) {
  const router = Router();

  router.param('id', (req, res, next, id) => {
    req.feature = features.get(id);
    if (!req.feature) throw new HttpError(404, 'Match not found');
    next();
  });

  router.post('/:id/predictions', auth.requireUser, async (req, res) => {
    const { runner } = req.feature;
    const state = runner.getState();
    const { innings, over, bucket } = parsePrediction(req.body, runner.match);
    // Between two matches, a prediction is for the match about to start.
    const round = state.result ? state.round + 1 : state.round;
    const prediction = { round, innings, over, bucket };

    // The first check is quick and covers almost every case. The database makes
    // the final decision, because a ball may be bowled while we are saving.
    const outcome = isLocked(state, prediction)
      ? 'locked'
      : await savePrediction(db, { userId: req.user.id, matchId: runner.match.id, ...prediction });

    if (outcome === 'locked') throw new HttpError(409, 'That over has already started');
    if (outcome === 'duplicate') throw new HttpError(409, 'You have already predicted this over');
    res.status(201).json({ prediction });
  });

  // My predictions in this match, and the computer's. The computer's choice for
  // an over stays hidden until I have made mine or the over has started.
  router.get('/:id/predictions', auth.requireUser, async (req, res) => {
    const { runner } = req.feature;
    const state = runner.getState();
    const find = (userId) =>
      findPredictions(db, { userId, matchId: runner.match.id, round: state.round });
    const [predictions, computer] = await Promise.all([find(req.user.id), find(COMPUTER_ID)]);
    const isMine = (over) => predictions.some((mine) => isSameOver(mine, over));
    res.json({
      predictions,
      computer: computer.filter((over) => isMine(over) || isLocked(state, over)),
    });
  });

  // All-time totals by default. ?scope=match gives only the match being played.
  router.get('/:id/leaderboard', async (req, res) => {
    const { runner, game } = req.feature;
    const leaderboard = req.query.scope === 'match'
      ? await game.getLiveLeaderboard()
      : await findLeaderboard(db, { matchId: runner.match.id });
    res.json({ leaderboard });
  });

  return router;
}

function parsePrediction(body, match) {
  const { innings, over, bucket } = body ?? {};
  if (innings !== 1 && innings !== 2) throw new HttpError(400, 'innings must be 1 or 2');
  if (!Number.isInteger(over) || over < 0 || over >= match.oversPerInnings) {
    throw new HttpError(400, `over must be a whole number from 0 to ${match.oversPerInnings - 1}`);
  }
  if (!BUCKETS.includes(bucket)) {
    throw new HttpError(400, `bucket must be one of: ${BUCKETS.join(', ')}`);
  }
  return { innings, over, bucket };
}
