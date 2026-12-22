// Sliding-window rate limiter: at most `limit` events per key in any
// `windowMs` stretch of time. Used for login attempts now, and chat later.
export function createRateLimiter({ limit, windowMs, now = Date.now }) {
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

  return {
    // 0 means allowed. Otherwise, how long until the next event is allowed.
    retryAfterMs(key) {
      const recent = recentEvents(key);
      if (recent.length < limit) return 0;
      return recent[recent.length - limit] + windowMs - now();
    },
    record(key) {
      eventsByKey.set(key, [...recentEvents(key), now()]);
    },
    reset(key) {
      eventsByKey.delete(key);
    },
  };
}
