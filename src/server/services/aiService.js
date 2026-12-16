import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_OLLAMA_ENDPOINT = "http://localhost:11434";
const DEFAULT_OLLAMA_CHAT_MODEL = "qwen3:4b-instruct";
const OLLAMA_TIMEOUT_MS = 150_000;
const CATEGORY_VALUES = ["auth", "billing", "bug", "feature", "general"];
const PRIORITY_VALUES = ["low", "medium", "high"];
const SYSTEM_PROMPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../prompts/ai1-system.txt",
);

const classificationSchema = {
  type: "object",
  properties: {
    category: { type: "string", enum: CATEGORY_VALUES },
    priority: { type: "string", enum: PRIORITY_VALUES },
  },
  required: ["category", "priority"],
  additionalProperties: false,
};

export class AiServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "AiServiceError";
    this.statusCode = statusCode;
  }
}

function isTimeoutError(error) {
  return error?.name === "TimeoutError" || error?.name === "AbortError";
}

function createOllamaError(error) {
  if (isTimeoutError(error)) {
    return new AiServiceError(
      "AI-модель не відповіла вчасно, спробуйте пізніше.",
      504,
    );
  }

  return new AiServiceError(
    "AI-функція тимчасово недоступна, спробуйте пізніше.",
    503,
  );
}

function validateClassification(value) {
  return (
    value !== null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    CATEGORY_VALUES.includes(value.category) &&
    PRIORITY_VALUES.includes(value.priority)
  );
}

export async function classifyTicket(ticketText) {
  let systemPrompt;

  try {
    systemPrompt = await readFile(SYSTEM_PROMPT_PATH, "utf8");
  } catch {
    throw new AiServiceError("Не вдалося завантажити системний промпт AI.", 500);
  }

  const endpoint = (
    process.env.OLLAMA_ENDPOINT || DEFAULT_OLLAMA_ENDPOINT
  ).replace(/\/+$/, "");
  const model = process.env.OLLAMA_CHAT_MODEL || DEFAULT_OLLAMA_CHAT_MODEL;
  let response;

  try {
    response = await fetch(`${endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: ticketText },
        ],
        stream: false,
        format: classificationSchema,
        options: { temperature: 0.2 },
      }),
    });
  } catch (error) {
    throw createOllamaError(error);
  }

  if (!response.ok) {
    throw new AiServiceError(
      "AI-функція тимчасово недоступна, спробуйте пізніше.",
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

    throw new AiServiceError("Ollama повернула некоректну відповідь.", 502);
  }

  const content = responseBody?.message?.content;
  let classification;

  try {
    classification = JSON.parse(content);
  } catch {
    throw new AiServiceError("AI-модель повернула невалідний JSON.", 502);
  }

  if (!validateClassification(classification)) {
    throw new AiServiceError(
      "AI-модель повернула некоректну категорію або пріоритет.",
      502,
    );
  }

  return {
    category: classification.category,
    priority: classification.priority,
  };
}
