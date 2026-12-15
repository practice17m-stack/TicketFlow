import assert from "node:assert/strict";
import test from "node:test";
import {
  TICKET_STATUSES,
  validateTicketInput,
} from "../models/ticket.js";

test("accepts valid ticket input", () => {
  const result = validateTicketInput({
    Title: "  Не працює вход  ",
    Description: "  Помилка авторизації  ",
    Status: "нова",
  });

  assert.deepEqual(result.value, {
    Title: "Не працює вход",
    Description: "Помилка авторизації",
    Status: "нова",
  });
});

test("rejects a blank title", () => {
  const result = validateTicketInput({
    Title: " ",
    Description: "",
    Status: "нова",
  });

  assert.match(result.errors.join(" "), /Назва є обов'язковою/);
});

test("rejects an unsupported status", () => {
  const result = validateTicketInput({
    Title: "Заявка",
    Description: "",
    Status: "закрита",
  });

  assert.match(result.errors.join(" "), /Статус має бути одним/);
});

test("defines all supported statuses", () => {
  assert.deepEqual(TICKET_STATUSES, ["нова", "в роботі", "вирішена"]);
});
