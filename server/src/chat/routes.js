import { Router } from 'express';
import { scoreOf } from '../../../shared/rules.js';
import { HttpError } from '../lib/http-error.js';
import { createRateLimiter } from '../lib/rate-limiter.js';
import { REASONS } from './moderator.js';
import { deleteMessage, findRecentMessages, insertMessage } from './store.js';

const MAX_LENGTH = 300;
const MESSAGES_ON_LOAD = 50;

export function createChatRouter({ db, auth, features, moderate, relay }) {
  const router = Router();
  const limiter = createRateLimiter({ limit: 5, windowMs: 10_000, name: 'chat', relay });

  router.param('id', (req, res, next, id) => {
    req.feature = features.get(id);
    if (!req.feature) throw new HttpError(404, 'Match not found');
    next();
  });

  router.get('/:id/chat', async (req, res) => {
    res.json({ messages: await findRecentMessages(db, req.params.id, MESSAGES_ON_LOAD) });
  });

  router.post('/:id/chat', auth.requireUser, async (req, res) => {
    const text = parseText(req.body);
    // Blocked messages count too, or someone could make the AI work without end.
    takeTurn(req.user.id);

    const verdict = await moderate(text);
    if (verdict !== 'allow') throw new HttpError(422, REASONS[verdict]);

    const { runner, tellEveryone } = req.feature;
    const score = scoreOf(runner.getState());
    const message = await insertMessage(db, {
      matchId: req.params.id,
      userId: req.user.id,
      text,
      innings: score.innings,
      overs: score.overs,
    });
    tellEveryone(req.params.id, { type: 'chat', message });
    res.status(201).json({ message });
  });

  // No filter is perfect, so an admin can remove a message for everyone.
  router.delete('/:id/chat/:messageId', auth.requireAdmin, async (req, res) => {
    const messageId = Number(req.params.messageId);
    const wasThere = Number.isSafeInteger(messageId) && messageId < 2 ** 31
      && await deleteMessage(db, req.params.id, messageId);
    if (!wasThere) throw new HttpError(404, 'Message not found');
    req.feature.tellEveryone(req.params.id, { type: 'chat-removed', id: messageId });
    res.json({ removed: messageId });
  });

  function takeTurn(userId) {
    const waitMs = limiter.retryAfterMs(userId);
    if (waitMs > 0) {
      const seconds = Math.ceil(waitMs / 1000);
      throw new HttpError(429, `You’re sending messages too quickly. Try again in ${seconds} s.`, {
        retryAfterSeconds: seconds,
      });
    }
    limiter.record(userId);
  }

  return router;
}

function parseText(body) {
  if (typeof body?.text !== 'string') throw new HttpError(400, 'text is required');
  const text = body.text.replace(/\s+/g, ' ').trim(); // line breaks become spaces
  if (text.length === 0) throw new HttpError(400, 'Write something first');
  if (text.length > MAX_LENGTH) {
    throw new HttpError(400, `Messages can be up to ${MAX_LENGTH} characters`);
  }
  return text;
}
