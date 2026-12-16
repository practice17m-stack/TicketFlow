import assert from "node:assert/strict";
import test from "node:test";
import {
  sortTicketsByStatusAndNewest,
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
    Category: "general",
    Priority: "low",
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

test("reports blank title and unsupported status together", () => {
  const result = validateTicketInput({
    Title: "   ",
    Description: "",
    Status: "закрита",
  });

  assert.deepEqual(result.errors, [
    "Назва є обов'язковою.",
    'Статус має бути одним зі значень: "нова", "в роботі", "вирішена".',
  ]);
});

test("rejects title and description that exceed limits", () => {
  const result = validateTicketInput({
    Title: "x".repeat(201),
    Description: "x".repeat(5001),
    Status: "нова",
  });

  assert.match(result.errors.join(" "), /Назва не може перевищувати 200 символів/);
  assert.match(result.errors.join(" "), /Опис не може перевищувати 5000 символів/);
});

test("rejects unknown ticket fields", () => {
  const result = validateTicketInput({
    Title: "Заявка",
    Description: "",
    Status: "нова",
    IsAdmin: true,
  });

  assert.match(result.errors.join(" "), /Непідтримувані поля: IsAdmin/);
});

test("accepts valid updated ticket fields", () => {
  const result = validateTicketInput({
    Title: "Оновлена назва",
    Description: "Оновлений опис",
    Status: "в роботі",
    Category: "bug",
    Priority: "high",
  });

  assert.deepEqual(result.value, {
    Title: "Оновлена назва",
    Description: "Оновлений опис",
    Status: "в роботі",
    Category: "bug",
    Priority: "high",
  });
});

test("rejects unsupported category and priority", () => {
  const result = validateTicketInput({
    Title: "Заявка",
    Description: "",
    Status: "нова",
    Category: "other",
    Priority: "urgent",
  });

  assert.match(result.errors.join(" "), /Категорія має бути одним/);
  assert.match(result.errors.join(" "), /Пріоритет має бути одним/);
});

test("defines all supported statuses", () => {
  assert.deepEqual(TICKET_STATUSES, ["нова", "в роботі", "вирішена"]);
});

test("sorts tickets by status and newest first", () => {
  const tickets = [
    { Id: 1, Status: "нова" },
    { Id: 3, Status: "вирішена" },
    { Id: 4, Status: "в роботі" },
    { Id: 5, Status: "нова" },
    { Id: 2, Status: "в роботі" },
  ];

  assert.deepEqual(
    sortTicketsByStatusAndNewest(tickets).map(({ Id }) => Id),
    [5, 1, 4, 2, 3],
  );
});
