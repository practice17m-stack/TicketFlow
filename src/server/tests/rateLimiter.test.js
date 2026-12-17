import assert from "node:assert/strict";
import test from "node:test";
import { createRateLimiter } from "../services/rateLimiter.js";

test("allows ten requests per minute and blocks the eleventh", () => {
  let currentTime = 1_000;
  const limiter = createRateLimiter({
    limit: 10,
    windowMs: 60_000,
    now: () => currentTime,
  });

  for (let index = 0; index < 10; index += 1) {
    assert.equal(limiter("client-a").allowed, true);
  }

  const blocked = limiter("client-a");
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.retryAfterSeconds, 60);

  currentTime += 60_000;
  assert.equal(limiter("client-a").allowed, true);
});

test("tracks rate limits independently per client", () => {
  const limiter = createRateLimiter({
    limit: 10,
    windowMs: 60_000,
  });

  for (let index = 0; index < 10; index += 1) {
    limiter("client-a");
  }

  assert.equal(limiter("client-b").allowed, true);
});
