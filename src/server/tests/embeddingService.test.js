import assert from "node:assert/strict";
import test from "node:test";
import {
  embedText,
  EMBEDDING_DIMENSIONS,
  EmbeddingServiceError,
} from "../services/embeddingService.js";

async function withMockedOllama(mockFetch, callback) {
  const originalFetch = globalThis.fetch;
  const originalEndpoint = process.env.OLLAMA_ENDPOINT;
  const originalModel = process.env.OLLAMA_EMBEDDING_MODEL;

  globalThis.fetch = mockFetch;
  process.env.OLLAMA_ENDPOINT = "http://ollama.test/";
  process.env.OLLAMA_EMBEDDING_MODEL = "test-embedding-model";

  try {
    await callback();
  } finally {
    globalThis.fetch = originalFetch;

    if (originalEndpoint === undefined) {
      delete process.env.OLLAMA_ENDPOINT;
    } else {
      process.env.OLLAMA_ENDPOINT = originalEndpoint;
    }

    if (originalModel === undefined) {
      delete process.env.OLLAMA_EMBEDDING_MODEL;
    } else {
      process.env.OLLAMA_EMBEDDING_MODEL = originalModel;
    }
  }
}

test("requests and validates a 768-dimensional Ollama embedding", async () => {
  const embedding = Array(EMBEDDING_DIMENSIONS).fill(0.25);
  const logEntries = [];

  await withMockedOllama(async (url, options) => {
    assert.equal(url, "http://ollama.test/api/embed");
    assert.equal(options.signal instanceof AbortSignal, true);

    const requestBody = JSON.parse(options.body);
    assert.equal(requestBody.model, "test-embedding-model");
    assert.equal(requestBody.input, "TicketFlow support request");

    return {
      ok: true,
      json: async () => ({
        embeddings: [embedding],
        usage: { input_tokens: 15, output_tokens: 0 },
      }),
    };
  }, async () => {
    assert.deepEqual(
      await embedText("TicketFlow support request", "embedding", {
        info(value) {
          logEntries.push(JSON.parse(value));
        },
      }),
      embedding,
    );
  });

  assert.equal(logEntries.length, 1);
  assert.equal(logEntries[0].feature, "embedding");
  assert.equal(logEntries[0].inputTokens, 15);
  assert.equal(logEntries[0].outputTokens, 0);
  assert.equal(logEntries[0].status, "success");
});

test("rejects an embedding with the wrong dimensions", async () => {
  await withMockedOllama(async () => ({
    ok: true,
    json: async () => ({ embeddings: [Array(767).fill(0.25)] }),
  }), async () => {
    await assert.rejects(
      embedText("TicketFlow support request"),
      (error) => error instanceof EmbeddingServiceError && error.statusCode === 502,
    );
  });
});

test("maps Ollama network errors to a service-unavailable error", async () => {
  await withMockedOllama(async () => {
    throw new TypeError("fetch failed");
  }, async () => {
    await assert.rejects(
      embedText("TicketFlow support request"),
      (error) => error instanceof EmbeddingServiceError && error.statusCode === 503,
    );
  });
});

test("maps Ollama timeouts to a gateway-timeout error", async () => {
  await withMockedOllama(async () => {
    throw new DOMException("The operation timed out", "TimeoutError");
  }, async () => {
    await assert.rejects(
      embedText("TicketFlow support request"),
      (error) => error instanceof EmbeddingServiceError && error.statusCode === 504,
    );
  });
});
