import assert from "node:assert/strict";
import test from "node:test";
import {
  extractTokenCounts,
  logModelCall,
} from "../services/modelLogger.js";

test("extracts Ollama token counters and usage fields", () => {
  assert.deepEqual(
    extractTokenCounts({
      prompt_eval_count: 12,
      eval_count: 7,
    }),
    { inputTokens: 12, outputTokens: 7 },
  );

  assert.deepEqual(
    extractTokenCounts({
      usage: {
        input_tokens: 21,
        output_tokens: 8,
      },
    }),
    { inputTokens: 21, outputTokens: 8 },
  );
});

test("returns null token counts when usage data is unavailable", () => {
  assert.deepEqual(extractTokenCounts({}), {
    inputTokens: null,
    outputTokens: null,
  });
});

test("logs only safe structured model metrics", () => {
  const entries = [];
  const logger = {
    info(value) {
      entries.push(JSON.parse(value));
    },
  };

  logModelCall(
    {
      feature: "ai-1",
      durationMs: 125,
      inputTokens: 10,
      outputTokens: 5,
      status: "success",
    },
    logger,
  );

  assert.deepEqual(entries, [
    {
      feature: "ai-1",
      durationMs: 125,
      inputTokens: 10,
      outputTokens: 5,
      status: "success",
    },
  ]);
});
