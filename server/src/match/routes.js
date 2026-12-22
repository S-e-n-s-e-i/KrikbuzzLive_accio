import { Router } from 'express';
import { HttpError } from '../lib/http-error.js';
import { findBallsSince } from './ball-store.js';
import { scorecardOf, scoreOf } from './rules.js';
import { OUTCOMES } from './simulator.js';

const MAX_BALLS_PER_REQUEST = 30;

// `runners` is a Map from match id to its runner.
export function createMatchRouter({ db, auth, runners }) {
  const router = Router();

  // Runs before every route below that has :id in its path.
  router.param('id', (req, res, next, id) => {
    req.runner = runners.get(id);
    if (!req.runner) throw new HttpError(404, 'Match not found');
    next();
  });

  router.get('/', (req, res) => {
    res.json({ matches: [...runners.values()].map(summarise) });
  });

  router.get('/:id', (req, res) => {
    res.json({ match: summarise(req.runner) });
  });

  router.get('/:id/scorecard', (req, res) => {
    const state = req.runner.getState();
    res.json({ round: state.round, result: state.result, innings: scorecardOf(state) });
  });

  router.get('/:id/balls', async (req, res) => {
    const since = parseSince(req.query.since);
    res.json({ balls: await findBallsSince(db, req.params.id, since) });
  });

  // Bowls extra balls right away. Body: { balls: 1 to 30, outcome: "wicket" },
  // both optional. The regular match carries on around them.
  router.post('/:id/simulate', auth.requireAdmin, async (req, res) => {
    const { balls: count = 1, outcome } = req.body ?? {};
    if (!Number.isInteger(count) || count < 1 || count > MAX_BALLS_PER_REQUEST) {
      throw new HttpError(400, `balls must be a whole number from 1 to ${MAX_BALLS_PER_REQUEST}`);
    }
    if (outcome !== undefined && !OUTCOMES.includes(outcome)) {
      throw new HttpError(400, `outcome must be one of: ${OUTCOMES.join(', ')}`);
    }
    const balls = [];
    for (let i = 0; i < count; i += 1) {
      const ball = await req.runner.bowl(outcome);
      if (ball) balls.push(ball);
    }
    res.json({ balls });
  });

  return router;
}

function summarise({ match, getState, getLastSeq }) {
  const state = getState();
  return {
    id: match.id,
    title: match.title,
    status: 'live',
    oversPerInnings: match.oversPerInnings,
    teams: match.teams.map(({ name, shortName }) => ({ name, shortName })),
    round: state.round,
    lastSeq: getLastSeq(),
    score: scoreOf(state),
  };
}

const MAX_SEQ = 2_147_483_647; // the largest value the seq column can hold

// Missing means "from the beginning". Shared with the WebSocket hub later.
export function parseSince(value = '0') {
  if (typeof value !== 'string' || !/^\d+$/.test(value) || Number(value) > MAX_SEQ) {
    throw new HttpError(400, 'since must be a whole number, 0 or more');
  }
  return Number(value);
}
