import assert from "node:assert/strict";
import test from "node:test";
import {
  OllamaClientError,
  requestOllama,
} from "../services/ollamaClient.js";

const options = {
  retryDelaysMs: [0, 0],
  delayImpl: async () => {},
};

test("retries transient Ollama responses and succeeds", async () => {
  let requestCount = 0;

  const response = await requestOllama(
    "/api/chat",
    { model: "test" },
    {
      ...options,
      fetchImpl: async () => {
        requestCount += 1;

        if (requestCount === 1) {
          return { ok: false, status: 429 };
        }

        if (requestCount === 2) {
          return { ok: false, status: 503 };
        }

        return { ok: true, status: 200 };
      },
    },
  );

  assert.equal(response.ok, true);
  assert.equal(requestCount, 3);
});

test("retries network failures up to two times", async () => {
  let requestCount = 0;

  await assert.rejects(
    requestOllama(
      "/api/chat",
      { model: "test" },
      {
        ...options,
        fetchImpl: async () => {
          requestCount += 1;
          throw new TypeError("fetch failed");
        },
      },
    ),
    (error) =>
      error instanceof OllamaClientError && error.statusCode === 503,
  );

  assert.equal(requestCount, 3);
});

test("retries timeout failures up to two times", async () => {
  let requestCount = 0;

  await assert.rejects(
    requestOllama(
      "/api/chat",
      { model: "test" },
      {
        ...options,
        fetchImpl: async () => {
          requestCount += 1;
          throw new DOMException("The operation timed out", "TimeoutError");
        },
      },
    ),
    (error) =>
      error instanceof OllamaClientError && error.statusCode === 504,
  );

  assert.equal(requestCount, 3);
});

test("does not retry permanent Ollama status codes", async () => {
  for (const status of [400, 401, 404]) {
    let requestCount = 0;

    await assert.rejects(
      requestOllama(
        "/api/chat",
        { model: "test" },
        {
          ...options,
          fetchImpl: async () => {
            requestCount += 1;
            return { ok: false, status };
          },
        },
      ),
      (error) =>
        error instanceof OllamaClientError &&
        error.statusCode === status,
    );

    assert.equal(requestCount, 1);
  }
});
