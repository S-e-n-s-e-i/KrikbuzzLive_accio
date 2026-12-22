import { Router } from 'express';
import { HttpError } from '../lib/http-error.js';
import { createRateLimiter } from '../lib/rate-limiter.js';
import { isRealSubscription } from './alerts.js';

// No login needed: a notification is only a way of watching the match.
export function createAlertRouter({ features }) {
  const router = Router();
  const limiter = createRateLimiter({ limit: 20, windowMs: 60_000 });

  router.param('id', (req, res, next, id) => {
    req.feature = features.get(id);
    if (!req.feature) throw new HttpError(404, 'Match not found');
    next();
  });

  // The browser needs this before it can create a subscription.
  router.get('/:id/wicket-alerts/key', (req, res) => {
    res.json({ key: req.feature.alerts.publicKey });
  });

  router.post('/:id/wicket-alerts', async (req, res) => {
    if (limiter.retryAfterMs(req.ip) > 0) throw new HttpError(429, 'Too many requests. Try again in a minute');
    limiter.record(req.ip);
    const subscription = req.body?.subscription;
    if (!isRealSubscription(subscription)) throw new HttpError(400, 'That is not a notification subscription');
    const round = await req.feature.alerts.add(subscription);
    if (round === null) throw new HttpError(503, 'Too many fans have alerts on right now');
    res.status(201).json({ round });
  });

  router.delete('/:id/wicket-alerts', async (req, res) => {
    if (typeof req.body?.endpoint !== 'string') throw new HttpError(400, 'endpoint is required');
    await req.feature.alerts.remove(req.body.endpoint);
    res.json({ removed: true });
  });

  return router;
}
