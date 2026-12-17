import assert from "node:assert/strict";
import test from "node:test";
import { createAgentTools } from "../services/agentTools.js";

test("get_today returns the current date in yyyy-MM-dd format", async () => {
  const tools = createAgentTools({
    now: () => new Date(2026, 11, 17, 16, 49),
  });

  assert.equal(await tools.execute("get_today"), "2026-12-17");
  assert.deepEqual(tools.actions[0], {
    tool: "get_today",
    arguments: {},
    result: "2026-12-17",
  });
});

test("search_tickets falls back to repository when vector search fails", async () => {
  const tools = createAgentTools({
    embeddingService: {
      embedText: async () => {
        throw new Error("embedding unavailable");
      },
    },
    vectorStore: {
      searchSimilar: async () => [],
    },
    ticketRepository: {
      getTickets: async () => [
        {
          Id: 7,
          Title: "Помилка входу",
          Description: "Не працює авторизація",
          Status: "нова",
        },
      ],
    },
  });

  const result = JSON.parse(
    await tools.execute("search_tickets", { query: "авторизація" }),
  );

  assert.deepEqual(result.tickets, [
    {
      Id: 7,
      Title: "Помилка входу",
      Description: "Не працює авторизація",
      Status: "нова",
    },
  ]);
  assert.match(result.next_action, /create_ticket/);
});

test("create_ticket returns a textual validation error", async () => {
  let createCalls = 0;
  const tools = createAgentTools({
    embeddingService: {
      embedText: async () => {
        throw new Error("embedding unavailable");
      },
    },
    ticketRepository: {
      getTickets: async () => [],
    },
    createTicket: async () => {
      createCalls += 1;
    },
  });

  await tools.execute("search_tickets", { query: "тестова проблема" });
  const result = await tools.execute("create_ticket", {
    title: " ",
    description: "",
    status: "закрита",
  });

  assert.match(result, /^Error:/);
  assert.match(result, /Назва є обов'язковою/);
  assert.match(result, /Статус має бути одним/);
  assert.equal(createCalls, 0);
  assert.equal(tools.actions.length, 2);
});

test("create_ticket accepts the attention status and records the created ticket", async () => {
  const tools = createAgentTools({
    embeddingService: {
      embedText: async () => {
        throw new Error("embedding unavailable");
      },
    },
    ticketRepository: {
      getTickets: async () => [],
    },
    createTicket: async (input) => ({
      Id: 12,
      ...input,
    }),
  });

  await tools.execute("search_tickets", { query: "потрібна увага" });
  const result = JSON.parse(
    await tools.execute("create_ticket", {
      title: "Потрібна увага",
      description: "Критична проблема",
      status: "Потребує уваги",
    }),
  );

  assert.deepEqual(result.ticket, {
    Id: 12,
    Title: "Потрібна увага",
    Description: "Критична проблема",
    Status: "Потребує уваги",
  });
  assert.equal(tools.actions.length, 2);
});

test("create_ticket refuses to run before search_tickets", async () => {
  const tools = createAgentTools();

  const result = await tools.execute("create_ticket", {
    title: "Заявка",
    description: "Опис",
    status: "нова",
  });

  assert.match(result, /^Error:/);
  assert.match(result, /search_tickets/);
  assert.equal(tools.actions.length, 1);
});
