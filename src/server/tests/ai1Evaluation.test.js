import assert from "node:assert/strict";
import test from "node:test";
import {
  AI1_EVALUATION_CASES,
  isAi1EvaluationAvailable,
  runAi1Evaluation,
  validateAi1Result,
} from "../services/ai1Evaluation.js";

test("validates variant 17 category and priority values", () => {
  assert.equal(
    validateAi1Result({ category: "auth", priority: "high" }),
    true,
  );
  assert.equal(
    validateAi1Result({ category: "unknown", priority: "high" }),
    false,
  );
  assert.equal(
    validateAi1Result({ category: "bug", priority: "urgent" }),
    false,
  );
});

test("evaluation set contains five Ukrainian cases with required types", () => {
  assert.deepEqual(
    AI1_EVALUATION_CASES.map((evaluationCase) => evaluationCase.id),
    ["normal", "short", "missing-data", "long", "injection"],
  );
  assert.equal(
    AI1_EVALUATION_CASES.every(
      (evaluationCase) =>
        typeof evaluationCase.text === "string" &&
        /[А-ЩЬЮЯІЇЄҐа-щьюяіїєґ]/u.test(evaluationCase.text),
    ),
    true,
  );
  assert.equal(
    AI1_EVALUATION_CASES.find(
      (evaluationCase) => evaluationCase.id === "long",
    ).text.length > 1000,
    true,
  );
});

test("runs all evaluation cases and returns a numeric pass rate", async () => {
  let requestCount = 0;
  const report = await runAi1Evaluation(async () => {
    requestCount += 1;
    return requestCount === 3
      ? { category: "invalid", priority: "high" }
      : { category: "general", priority: "low" };
  });

  assert.equal(requestCount, 5);
  assert.equal(report.passRate, 80);
  assert.deepEqual(
    report.results.map((result) => result.status),
    ["PASS", "PASS", "FAIL", "PASS", "PASS"],
  );
});

test("AI-1 evaluation endpoint is development-only", () => {
  assert.equal(isAi1EvaluationAvailable("development"), true);
  assert.equal(isAi1EvaluationAvailable("production"), false);
  assert.equal(isAi1EvaluationAvailable(undefined), false);
});
