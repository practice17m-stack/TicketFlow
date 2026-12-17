export const EMBEDDING_DIMENSIONS = 768;

const DEFAULT_OLLAMA_EMBEDDING_MODEL = "embeddinggemma";
import {
  OllamaClientError,
  requestOllama,
} from "./ollamaClient.js";
import {
  extractTokenCounts,
  logModelCall,
} from "./modelLogger.js";

export class EmbeddingServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "EmbeddingServiceError";
    this.statusCode = statusCode;
  }
}

export async function embedText(
  text,
  feature = "embedding",
  logger = console,
) {
  if (typeof text !== "string" || !text.trim()) {
    throw new EmbeddingServiceError("Текст для embedding не може бути порожнім.", 400);
  }

  const model =
    process.env.OLLAMA_EMBEDDING_MODEL || DEFAULT_OLLAMA_EMBEDDING_MODEL;
  let response;
  let responseBody;
  let inputTokens = null;
  let outputTokens = null;
  let status = "success";
  const startedAt = Date.now();

  try {
    try {
      response = await requestOllama("/api/embed", { model, input: text });
    } catch (error) {
      if (error instanceof OllamaClientError && error.statusCode === 504) {
        throw new EmbeddingServiceError(
          "Створення embedding перевищило час очікування.",
          504,
        );
      }

      if (error instanceof OllamaClientError && error.statusCode === 429) {
        throw new EmbeddingServiceError(
          "Забагато запитів до Ollama, спробуйте за хвилину.",
          429,
        );
      }

      throw new EmbeddingServiceError(
        "Сервіс Ollama для embedding тимчасово недоступний.",
        503,
      );
    }

    try {
      responseBody = await response.json();
    } catch {
      throw new EmbeddingServiceError(
        "Ollama повернула некоректну відповідь для embedding.",
        502,
      );
    }
    const tokenCounts = extractTokenCounts(responseBody);
    inputTokens = tokenCounts.inputTokens;
    outputTokens = tokenCounts.outputTokens;

    const embedding = responseBody?.embeddings?.[0];
    if (
      !Array.isArray(embedding) ||
      embedding.length !== EMBEDDING_DIMENSIONS ||
      !embedding.every((value) => Number.isFinite(value))
    ) {
      throw new EmbeddingServiceError(
        `Embedding має бути масивом із ${EMBEDDING_DIMENSIONS} числових значень.`,
        502,
      );
    }

    return embedding;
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
