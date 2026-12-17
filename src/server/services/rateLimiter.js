export function createRateLimiter({
  limit,
  windowMs,
  now = () => Date.now(),
}) {
  const requests = new Map();

  return function check(key) {
    const currentTime = now();

    for (const [storedKey, storedEntry] of requests) {
      if (currentTime >= storedEntry.resetAt) {
        requests.delete(storedKey);
      }
    }

    const entry = requests.get(key);

    if (!entry || currentTime >= entry.resetAt) {
      requests.set(key, {
        count: 1,
        resetAt: currentTime + windowMs,
      });
      return { allowed: true, retryAfterSeconds: 0 };
    }

    if (entry.count >= limit) {
      return {
        allowed: false,
        retryAfterSeconds: Math.ceil((entry.resetAt - currentTime) / 1000),
      };
    }

    entry.count += 1;
    return { allowed: true, retryAfterSeconds: 0 };
  };
}
