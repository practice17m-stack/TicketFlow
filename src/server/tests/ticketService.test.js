import assert from "node:assert/strict";
import test from "node:test";
import {
  createTicket,
  updateTicket,
} from "../services/ticketService.js";

async function expectPromptReturn(operation) {
  let timeout;
  const timeoutPromise = new Promise((_, reject) => {
    timeout = setTimeout(
      () => reject(new Error("Ticket operation waited for Ollama.")),
      100,
    );
  });

  try {
    return await Promise.race([operation(), timeoutPromise]);
  } finally {
    clearTimeout(timeout);
  }
}

test("ticket create and update do not wait for Ollama indexing", async () => {
  const originalFetch = globalThis.fetch;
  const originalSupabaseUrl = process.env.SUPABASE_URL;
  const originalSupabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  globalThis.fetch = () => new Promise(() => {});
  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    const ticket = await expectPromptReturn(() =>
      createTicket({
        Title: "Тестова заявка",
        Description: "Опис тестової заявки",
        Status: "нова",
        Category: "general",
        Priority: "low",
      }),
    );

    assert.equal(ticket.Title, "Тестова заявка");

    const updatedTicket = await expectPromptReturn(() =>
      updateTicket(ticket.Id, {
        Title: "Оновлена тестова заявка",
        Description: "Оновлений опис",
        Status: "в роботі",
        Category: "general",
        Priority: "medium",
      }),
    );

    assert.equal(updatedTicket.Title, "Оновлена тестова заявка");
  } finally {
    globalThis.fetch = originalFetch;

    if (originalSupabaseUrl === undefined) {
      delete process.env.SUPABASE_URL;
    } else {
      process.env.SUPABASE_URL = originalSupabaseUrl;
    }

    if (originalSupabaseKey === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalSupabaseKey;
    }
  }
});
