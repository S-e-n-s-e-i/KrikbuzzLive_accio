import { createRelay } from '../realtime/relay.js';

// Sliding-window rate limiter: at most `limit` events per key in any
// `windowMs` stretch of time. With a `relay`, servers tell each other about every
// event, so using two servers does not double anyone's limit.
export function createRateLimiter({
  limit, windowMs, name, relay = createRelay(), now = Date.now,
}) {
  const eventsByKey = new Map(); // key -> timestamps, oldest first

  function recentEvents(key) {
    const windowStart = now() - windowMs;
    const recent = (eventsByKey.get(key) ?? []).filter((time) => time > windowStart);
    if (recent.length > 0) eventsByKey.set(key, recent);
    else eventsByKey.delete(key);
    return recent;
  }

  // Forget keys nobody has used lately, so memory does not grow forever.
  const cleanup = setInterval(() => {
    for (const key of [...eventsByKey.keys()]) recentEvents(key);
  }, windowMs);
  cleanup.unref(); // this timer alone should not keep the process alive

  const add = (key) => eventsByKey.set(key, [...recentEvents(key), now()]);
  relay.on(`limit/${name}`, ({ key, isReset }) => (isReset ? eventsByKey.delete(key) : add(key)));

  return {
    // 0 means allowed. Otherwise, how long until the next event is allowed.
    retryAfterMs(key) {
      const recent = recentEvents(key);
      if (recent.length < limit) return 0;
      return recent[recent.length - limit] + windowMs - now();
    },
    record(key) {
      add(key);
      relay.publish(`limit/${name}`, { key });
    },
    reset(key) {
      eventsByKey.delete(key);
      relay.publish(`limit/${name}`, { key, isReset: true });
    },
  };
}
