import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createAgentTools } from "./agentTools.js";
import {
  OllamaClientError,
  requestOllama,
} from "./ollamaClient.js";
import {
  extractTokenCounts,
  logModelCall,
} from "./modelLogger.js";
import { wrapPromptData } from "./promptData.js";

const DEFAULT_OLLAMA_CHAT_MODEL = "qwen3:4b-instruct";
const MAX_ITERATIONS = 5;
const SYSTEM_PROMPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../prompts/ai3-system.txt",
);

export class AgentServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "AgentServiceError";
    this.statusCode = statusCode;
  }
}

function createOllamaError(error) {
  if (error instanceof OllamaClientError && error.statusCode === 504) {
    return new AgentServiceError(
      "AI-модель не відповіла вчасно, спробуйте пізніше.",
      504,
    );
  }

  if (error instanceof OllamaClientError && error.statusCode === 429) {
    return new AgentServiceError(
      "Забагато запитів до AI, спробуйте за хвилину.",
      429,
    );
  }

  return new AgentServiceError(
    "AI-агент тимчасово недоступний, спробуйте пізніше.",
    503,
  );
}

async function requestChat(messages, tools, fetchImpl) {
  const model = process.env.OLLAMA_CHAT_MODEL || DEFAULT_OLLAMA_CHAT_MODEL;
  let response;
  let responseBody;
  const startedAt = Date.now();

  try {
    response = await requestOllama(
      "/api/chat",
      {
        model,
        messages,
        tools,
        stream: false,
        options: { temperature: 0.2, num_predict: 500 },
      },
      { fetchImpl },
    );
  } catch (error) {
    throw createOllamaError(error);
  }

  try {
    responseBody = await response.json();
  } catch (error) {
    throw new AgentServiceError("Ollama повернула некоректну відповідь.", 502);
  }

  const message = responseBody?.message;
  if (!message || typeof message !== "object") {
    throw new AgentServiceError("Ollama повернула некоректну відповідь.", 502);
  }

  return {
    message,
    durationMs: Date.now() - startedAt,
    ...extractTokenCounts(responseBody),
  };
}

export async function runAgent(requestText, options = {}) {
  if (typeof requestText !== "string" || !requestText.trim()) {
    throw new AgentServiceError("Запит не може бути порожнім.", 400);
  }

  let systemPrompt;

  try {
    systemPrompt = await readFile(SYSTEM_PROMPT_PATH, "utf8");
  } catch {
    throw new AgentServiceError(
      "Не вдалося завантажити системний промпт AI-3.",
      503,
    );
  }

  const toolRegistry = options.toolRegistry ?? createAgentTools();
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const feature = options.feature ?? "ai-3";
  const logger = options.logger ?? console;
  const messages = [
    { role: "system", content: systemPrompt },
    {
      role: "user",
      content: wrapPromptData("user_request", requestText.trim()),
    },
  ];

  let status = "success";
  let durationMs = 0;
  let inputTokens = 0;
  let outputTokens = 0;
  let hasTokenCounts = true;

  try {
    for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
      const stepStartedAt = Date.now();
      let result;

      try {
        result = await requestChat(
          messages,
          toolRegistry.definitions,
          fetchImpl,
        );
      } catch (error) {
        durationMs += Date.now() - stepStartedAt;
        throw error;
      }

      durationMs += Date.now() - stepStartedAt;
      if (result.inputTokens === null || result.outputTokens === null) {
        hasTokenCounts = false;
      } else {
        inputTokens += result.inputTokens;
        outputTokens += result.outputTokens;
      }

      const message = result.message;
      const toolCalls = message.tool_calls;

      if (Array.isArray(toolCalls) && toolCalls.length > 0) {
        messages.push({
          role: "assistant",
          content: typeof message.content === "string" ? message.content : "",
          tool_calls: toolCalls,
        });

        for (const toolCall of toolCalls) {
          const name = toolCall?.function?.name;
          const args = toolCall?.function?.arguments ?? {};
          let toolResult;

          try {
            toolResult = await toolRegistry.execute(name, args);
          } catch (error) {
            toolResult = `Error: ${
              error?.message ?? "Не вдалося виконати інструмент."
            }`;
          }

          messages.push({
            role: "tool",
            content: wrapPromptData("tool_result", String(toolResult)),
          });
        }

        continue;
      }

      if (typeof message.content !== "string" || !message.content.trim()) {
        throw new AgentServiceError(
          "AI-модель повернула порожню відповідь.",
          502,
        );
      }

      return {
        answer: message.content.trim(),
        actions: [...toolRegistry.actions],
      };
    }

    return {
      answer:
        "Досягнуто ліміт із 5 ітерацій. Запит не вдалося завершити повністю.",
      actions: [...toolRegistry.actions],
    };
  } catch (error) {
    status = "error";
    throw error;
  } finally {
    logModelCall(
      {
        feature,
        durationMs,
        inputTokens: hasTokenCounts ? inputTokens : null,
        outputTokens: hasTokenCounts ? outputTokens : null,
        status,
      },
      logger,
    );
  }
}
