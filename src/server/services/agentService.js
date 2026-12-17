import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createAgentTools } from "./agentTools.js";

const DEFAULT_OLLAMA_ENDPOINT = "http://localhost:11434";
const DEFAULT_OLLAMA_CHAT_MODEL = "qwen3:4b-instruct";
const OLLAMA_TIMEOUT_MS = 150_000;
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

function isTimeoutError(error) {
  return error?.name === "TimeoutError" || error?.name === "AbortError";
}

function createOllamaError(error) {
  if (isTimeoutError(error)) {
    return new AgentServiceError(
      "AI-модель не відповіла вчасно, спробуйте пізніше.",
      504,
    );
  }

  return new AgentServiceError(
    "AI-агент тимчасово недоступний, спробуйте пізніше.",
    503,
  );
}

async function requestChat(messages, tools, fetchImpl) {
  const endpoint = (
    process.env.OLLAMA_ENDPOINT || DEFAULT_OLLAMA_ENDPOINT
  ).replace(/\/+$/, "");
  const model = process.env.OLLAMA_CHAT_MODEL || DEFAULT_OLLAMA_CHAT_MODEL;
  let response;

  try {
    response = await fetchImpl(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages,
        tools,
        stream: false,
        options: { temperature: 0.2 },
      }),
    });
  } catch (error) {
    throw createOllamaError(error);
  }

  if (!response.ok) {
    throw new AgentServiceError(
      "AI-агент тимчасово недоступний, спробуйте пізніше.",
      503,
    );
  }

  let responseBody;

  try {
    responseBody = await response.json();
  } catch (error) {
    if (isTimeoutError(error)) {
      throw createOllamaError(error);
    }

    throw new AgentServiceError("Ollama повернула некоректну відповідь.", 502);
  }

  const message = responseBody?.message;
  if (!message || typeof message !== "object") {
    throw new AgentServiceError("Ollama повернула некоректну відповідь.", 502);
  }

  return message;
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
  const messages = [
    { role: "system", content: systemPrompt },
    { role: "user", content: requestText.trim() },
  ];

  for (let iteration = 0; iteration < MAX_ITERATIONS; iteration += 1) {
    const message = await requestChat(
      messages,
      toolRegistry.definitions,
      fetchImpl,
    );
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
          content: String(toolResult),
        });
      }

      continue;
    }

    if (typeof message.content !== "string" || !message.content.trim()) {
      throw new AgentServiceError("AI-модель повернула порожню відповідь.", 502);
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
}
