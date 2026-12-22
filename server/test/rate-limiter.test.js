import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRateLimiter } from '../src/lib/rate-limiter.js';

test('allows the limit, blocks the next one, and frees a slot as the oldest expires', () => {
  let time = 0; // a fake clock, so the test does not have to wait
  const limiter = createRateLimiter({ limit: 2, windowMs: 1000, now: () => time });

  limiter.record('asha');
  time = 400;
  limiter.record('asha');
  assert.equal(limiter.retryAfterMs('asha'), 600);
  assert.equal(limiter.retryAfterMs('ravi'), 0, 'other fans are not affected');

  time = 1000; // the first event is now a full window old
  assert.equal(limiter.retryAfterMs('asha'), 0);
  limiter.record('asha');
  assert.equal(limiter.retryAfterMs('asha'), 400);

  limiter.reset('asha');
  assert.equal(limiter.retryAfterMs('asha'), 0);
});
