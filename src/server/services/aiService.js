import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
} from "../models/ticket.js";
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
const SYSTEM_PROMPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../prompts/ai1-system.txt",
);

const classificationSchema = {
  type: "object",
  properties: {
    category: { type: "string", enum: TICKET_CATEGORIES },
    priority: { type: "string", enum: TICKET_PRIORITIES },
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

function createOllamaError(error) {
  if (error instanceof OllamaClientError && error.statusCode === 504) {
    return new AiServiceError(
      "AI-модель не відповіла вчасно, спробуйте пізніше.",
      504,
    );
  }

  if (error instanceof OllamaClientError && error.statusCode === 429) {
    return new AiServiceError(
      "Забагато запитів до AI, спробуйте за хвилину.",
      429,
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
    TICKET_CATEGORIES.includes(value.category) &&
    TICKET_PRIORITIES.includes(value.priority)
  );
}

async function requestChat(
  messages,
  format,
  feature = "ai-1",
  logger = console,
) {
  const model = process.env.OLLAMA_CHAT_MODEL || DEFAULT_OLLAMA_CHAT_MODEL;
  const body = {
    model,
    messages,
    stream: false,
    options: { temperature: 0.2, num_predict: 500 },
  };

  if (format) {
    body.format = format;
  }

  let response;
  let responseBody;
  let inputTokens = null;
  let outputTokens = null;
  let status = "success";
  const startedAt = Date.now();

  try {
    try {
      response = await requestOllama("/api/chat", body);
    } catch (error) {
      throw createOllamaError(error);
    }

    try {
      responseBody = await response.json();
    } catch {
      throw new AiServiceError(
        "Ollama повернула некоректну відповідь.",
        502,
      );
    }
    const tokenCounts = extractTokenCounts(responseBody);
    inputTokens = tokenCounts.inputTokens;
    outputTokens = tokenCounts.outputTokens;

    const content = responseBody?.message?.content;
    if (typeof content !== "string") {
      throw new AiServiceError("Ollama повернула некоректну відповідь.", 502);
    }

    return content;
  } catch (error) {
    status = "error";
    throw error;
  } finally {
    logModelCall(
      {
        feature,
        durationMs: Date.now() - startedAt,
        inputTokens,
        outputTokens,
        status,
      },
      logger,
    );
  }
}

export async function classifyTicket(
  ticketText,
  feature = "ai-1",
  logger = console,
) {
  let systemPrompt;

  try {
    systemPrompt = await readFile(SYSTEM_PROMPT_PATH, "utf8");
  } catch {
    throw new AiServiceError("Не вдалося завантажити системний промпт AI.", 500);
  }

  const content = await requestChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: wrapPromptData("user_text", ticketText) },
    ],
    classificationSchema,
    feature,
    logger,
  );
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

export async function generateAnswer(
  systemPrompt,
  userPrompt,
  feature = "ai-2",
  logger = console,
) {
  if (
    typeof systemPrompt !== "string" ||
    !systemPrompt.trim() ||
    typeof userPrompt !== "string" ||
    !userPrompt.trim()
  ) {
    throw new AiServiceError(
      "Промпт і запитання не можуть бути порожніми.",
      400,
    );
  }

  const answer = await requestChat(
    [
      { role: "system", content: systemPrompt },
      { role: "user", content: userPrompt },
    ],
    undefined,
    feature,
    logger,
  );
  const trimmedAnswer = answer.trim();

  if (!trimmedAnswer) {
    throw new AiServiceError("AI-модель повернула порожню відповідь.", 502);
  }

  return trimmedAnswer;
}
