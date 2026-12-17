import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_QUESTION_LENGTH,
  MAX_TICKET_TEXT_LENGTH,
  validateAiText,
} from "../services/aiRequestLimits.js";

test("accepts AI input at the configured limits", () => {
  assert.equal(
    validateAiText("x".repeat(MAX_QUESTION_LENGTH), MAX_QUESTION_LENGTH, "Запитання")
      .value.length,
    MAX_QUESTION_LENGTH,
  );
  assert.equal(
    validateAiText(
      "x".repeat(MAX_TICKET_TEXT_LENGTH),
      MAX_TICKET_TEXT_LENGTH,
      "Текст заявки",
    ).value.length,
    MAX_TICKET_TEXT_LENGTH,
  );
});

test("rejects AI input over the configured limits", () => {
  assert.match(
    validateAiText(
      "x".repeat(MAX_QUESTION_LENGTH + 1),
      MAX_QUESTION_LENGTH,
      "Запитання",
    ).error,
    /1000/,
  );
  assert.match(
    validateAiText(
      "x".repeat(MAX_TICKET_TEXT_LENGTH + 1),
      MAX_TICKET_TEXT_LENGTH,
      "Текст заявки",
    ).error,
    /4000/,
  );
});
