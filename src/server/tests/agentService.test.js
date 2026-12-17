import assert from "node:assert/strict";
import test from "node:test";
import { runAgent } from "../services/agentService.js";

function toolRegistryWithActions() {
  return {
    definitions: [
      {
        type: "function",
        function: {
          name: "get_today",
          parameters: { type: "object", properties: {} },
        },
      },
    ],
    actions: [],
    async execute(name, args) {
      const result = "2026-12-17";
      this.actions.push({ tool: name, arguments: args, result });
      return result;
    },
  };
}

test("runs tool calls and continues until the model returns text", async () => {
  const registry = toolRegistryWithActions();
  let requestCount = 0;
  const logEntries = [];

  const result = await runAgent("Яка сьогодні дата?", {
    toolRegistry: registry,
    logger: {
      info(value) {
        logEntries.push(JSON.parse(value));
      },
    },
    fetchImpl: async (_url, options) => {
      requestCount += 1;
      const body = JSON.parse(options.body);
      assert.equal(body.options.num_predict, 500);

      if (requestCount === 1) {
        assert.equal(body.tools[0].function.name, "get_today");
        assert.equal(
          body.messages[1].content,
          "<user_request>\nЯка сьогодні дата?\n</user_request>",
        );
        return {
          ok: true,
          json: async () => ({
            message: {
              role: "assistant",
              content: "",
              tool_calls: [
                {
                  function: {
                    name: "get_today",
                    arguments: {},
                  },
                },
              ],
            },
            prompt_eval_count: 12,
            eval_count: 3,
          }),
        };
      }

      assert.equal(body.messages.at(-1).role, "tool");
      assert.equal(
        body.messages.at(-1).content,
        "<tool_result>\n2026-12-17\n</tool_result>",
      );
      return {
        ok: true,
        json: async () => ({
          message: {
            role: "assistant",
            content: "Сьогодні 17 грудня 2026 року.",
          },
          prompt_eval_count: 20,
          eval_count: 4,
        }),
      };
    },
  });

  assert.equal(result.answer, "Сьогодні 17 грудня 2026 року.");
  assert.equal(requestCount, 2);
  assert.deepEqual(result.actions, [
    {
      tool: "get_today",
      arguments: {},
      result: "2026-12-17",
    },
  ]);
  assert.equal(logEntries.length, 1);
  assert.equal(logEntries[0].feature, "ai-3");
  assert.equal(logEntries[0].inputTokens, 32);
  assert.equal(logEntries[0].outputTokens, 7);
  assert.equal(logEntries[0].status, "success");
  assert.equal(typeof logEntries[0].durationMs, "number");
});

test("stops after five model iterations", async () => {
  const registry = toolRegistryWithActions();
  let requestCount = 0;

  const result = await runAgent("Перевір дату", {
    toolRegistry: registry,
    fetchImpl: async () => {
      requestCount += 1;
      return {
        ok: true,
        json: async () => ({
          message: {
            role: "assistant",
            content: "",
            tool_calls: [
              {
                function: {
                  name: "get_today",
                  arguments: {},
                },
              },
            ],
          },
        }),
      };
    },
  });

  assert.equal(requestCount, 5);
  assert.match(result.answer, /ліміт із 5 ітерацій/);
  assert.equal(result.actions.length, 5);
});
