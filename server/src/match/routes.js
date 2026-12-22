import { Router } from 'express';
import { HttpError } from '../lib/http-error.js';
import { parseSince } from '../lib/parse-since.js';
import { scorecardOf, scoreOf } from '../../../shared/rules.js';
import { OUTCOMES } from './simulator.js';

const MAX_BALLS_PER_REQUEST = 30;

// `features` is a Map from match id to everything set up for it in match/setup.js.
export function createMatchRouter({ auth, features }) {
  const router = Router();

  // Runs before every route below that has :id in its path.
  router.param('id', (req, res, next, id) => {
    req.feature = features.get(id);
    if (!req.feature) throw new HttpError(404, 'Match not found');
    next();
  });

  router.get('/', (req, res) => {
    res.json({ matches: [...features.values()].map(summarise) });
  });

  router.get('/:id', (req, res) => {
    res.json({ match: summarise(req.feature) });
  });

  router.get('/:id/scorecard', (req, res) => {
    const state = req.feature.runner.getState();
    res.json({ round: state.round, result: state.result, innings: scorecardOf(state) });
  });

  router.get('/:id/balls', (req, res) => {
    const since = parseSince(req.query.since ?? '0');
    res.json({ balls: req.feature.runner.getBallsSince(since) });
  });

  // The latest finished innings, or null before the first one ends.
  router.get('/:id/summary', async (req, res) => {
    res.json({ summary: await req.feature.summaries.getLatest() });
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
      const { runner } = req.feature;
      // Null means another server bowled at that very moment, so try once more.
      const ball = await runner.bowl(outcome) ?? await runner.bowl(outcome);
      if (ball) balls.push(ball);
    }
    res.json({ balls });
  });

  return router;
}

function summarise({ runner, computer }) {
  const { match } = runner;
  const state = runner.getState();
  return {
    id: match.id,
    title: match.title,
    status: 'live',
    oversPerInnings: match.oversPerInnings,
    teams: match.teams.map(({ name, shortName, players }) => ({
      name,
      shortName,
      players: players.map((player) => ({ name: player.name })), // in batting order
    })),
    round: state.round,
    lastSeq: runner.getLastSeq(),
    score: scoreOf(state),
    forecast: computer.getForecast(), // who will probably win
  };
}
