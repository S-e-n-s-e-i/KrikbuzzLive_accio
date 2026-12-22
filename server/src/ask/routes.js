import { Router } from 'express';
import { HttpError } from '../lib/http-error.js';
import { createRateLimiter } from '../lib/rate-limiter.js';

const MAX_LENGTH = 200;

export function createAskRouter({ auth, features, relay }) {
  const router = Router();
  const limiter = createRateLimiter({ limit: 10, windowMs: 60_000, name: 'ask', relay });

  router.post('/:id/ask', auth.requireUser, async (req, res) => {
    const feature = features.get(req.params.id);
    if (!feature) throw new HttpError(404, 'Match not found');

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!question) throw new HttpError(400, 'question is required');
    if (question.length > MAX_LENGTH) {
      throw new HttpError(400, `Questions can be up to ${MAX_LENGTH} characters`);
    }
    const waitMs = limiter.retryAfterMs(req.user.id);
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1000);
      throw new HttpError(429, `That’s a lot of questions. Try again in ${seconds} s.`, {
        retryAfterSeconds: seconds,
      });
    }
    limiter.record(req.user.id);
    res.json(await feature.ask.answer(question));
  });

  return router;
}
