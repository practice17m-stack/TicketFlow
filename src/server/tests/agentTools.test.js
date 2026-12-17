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

  assert.deepEqual(result, [
    {
      Id: 7,
      Title: "Помилка входу",
      Description: "Не працює авторизація",
      Status: "нова",
    },
  ]);
});

test("create_ticket returns a textual validation error", async () => {
  let createCalls = 0;
  const tools = createAgentTools({
    createTicket: async () => {
      createCalls += 1;
    },
  });

  const result = await tools.execute("create_ticket", {
    title: " ",
    description: "",
    status: "закрита",
  });

  assert.match(result, /^Error:/);
  assert.match(result, /Назва є обов'язковою/);
  assert.match(result, /Статус має бути одним/);
  assert.equal(createCalls, 0);
  assert.equal(tools.actions.length, 1);
});

test("create_ticket accepts the attention status and records the created ticket", async () => {
  const tools = createAgentTools({
    createTicket: async (input) => ({
      Id: 12,
      ...input,
    }),
  });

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
  assert.equal(tools.actions.length, 1);
});
