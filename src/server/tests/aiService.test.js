import assert from "node:assert/strict";
import test from "node:test";
import {
  AiServiceError,
  classifyTicket,
  generateAnswer,
} from "../services/aiService.js";

async function withMockedOllama(mockFetch, callback) {
  const originalFetch = globalThis.fetch;
  const originalEndpoint = process.env.OLLAMA_ENDPOINT;
  const originalModel = process.env.OLLAMA_CHAT_MODEL;

  globalThis.fetch = mockFetch;
  process.env.OLLAMA_ENDPOINT = "http://ollama.test/";
  process.env.OLLAMA_CHAT_MODEL = "test-model";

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
      delete process.env.OLLAMA_CHAT_MODEL;
    } else {
      process.env.OLLAMA_CHAT_MODEL = originalModel;
    }
  }
}

test("classifies ticket text using Ollama structured output", async () => {
  const logEntries = [];

  await withMockedOllama(async (url, options) => {
    assert.equal(url, "http://ollama.test/api/chat");

    const requestBody = JSON.parse(options.body);
    assert.equal(requestBody.model, "test-model");
    assert.equal(requestBody.stream, false);
    assert.equal(requestBody.options.temperature, 0.2);
    assert.equal(requestBody.options.num_predict, 500);
    assert.deepEqual(requestBody.format.required, ["category", "priority"]);
    assert.equal(
      requestBody.messages[1].content,
      "<user_text>\nНе працює вхід\n</user_text>",
    );

    return {
      ok: true,
      json: async () => ({
        message: {
          content: JSON.stringify({ category: "auth", priority: "high" }),
        },
        prompt_eval_count: 10,
        eval_count: 5,
      }),
    };
  }, async () => {
    assert.deepEqual(await classifyTicket("Не працює вхід", "ai-1", {
      info(value) {
        logEntries.push(JSON.parse(value));
      },
    }), {
      category: "auth",
      priority: "high",
    });
  });

  assert.equal(logEntries.length, 1);
  assert.equal(logEntries[0].feature, "ai-1");
  assert.equal(logEntries[0].inputTokens, 10);
  assert.equal(logEntries[0].outputTokens, 5);
  assert.equal(logEntries[0].status, "success");
});

test("rejects invalid classification values from Ollama", async () => {
  await withMockedOllama(async () => ({
    ok: true,
    json: async () => ({
      message: {
        content: JSON.stringify({ category: "other", priority: "high" }),
      },
    }),
  }), async () => {
    await assert.rejects(
      classifyTicket("Заявка"),
      (error) => error instanceof AiServiceError && error.statusCode === 502,
    );
  });
});

test("rejects invalid JSON returned by Ollama", async () => {
  await withMockedOllama(async () => ({
    ok: true,
    json: async () => ({
      message: { content: "not-json" },
    }),
  }), async () => {
    await assert.rejects(
      classifyTicket("Заявка"),
      (error) => error instanceof AiServiceError && error.statusCode === 502,
    );
  });
});

test("maps Ollama network errors to a service-unavailable error", async () => {
  await withMockedOllama(async () => {
    throw new TypeError("fetch failed");
  }, async () => {
    await assert.rejects(
      classifyTicket("Заявка"),
      (error) => error instanceof AiServiceError && error.statusCode === 503,
    );
  });
});

test("maps Ollama timeouts to a gateway-timeout error", async () => {
  await withMockedOllama(async () => {
    throw new DOMException("The operation timed out", "TimeoutError");
  }, async () => {
    await assert.rejects(
      classifyTicket("Заявка"),
      (error) => error instanceof AiServiceError && error.statusCode === 504,
    );
  });
});

test("generates an answer without the classification JSON schema", async () => {
  await withMockedOllama(async (_url, options) => {
    const requestBody = JSON.parse(options.body);
    assert.equal(requestBody.format, undefined);
    assert.equal(requestBody.messages[0].content, "Use only the supplied context.");
    assert.equal(requestBody.messages[1].content, "CONTEXT: [1] Ticket details");

    return {
      ok: true,
      json: async () => ({
        message: { content: "Відповідь за контекстом [1]." },
      }),
    };
  }, async () => {
    assert.equal(
      await generateAnswer(
        "Use only the supplied context.",
        "CONTEXT: [1] Ticket details",
      ),
      "Відповідь за контекстом [1].",
    );
  });
});
