export const EMBEDDING_DIMENSIONS = 768;

const DEFAULT_OLLAMA_EMBEDDING_MODEL = "embeddinggemma";
import {
  OllamaClientError,
  requestOllama,
} from "./ollamaClient.js";

export class EmbeddingServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "EmbeddingServiceError";
    this.statusCode = statusCode;
  }
}

export async function embedText(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new EmbeddingServiceError("Текст для embedding не може бути порожнім.", 400);
  }

  const model =
    process.env.OLLAMA_EMBEDDING_MODEL || DEFAULT_OLLAMA_EMBEDDING_MODEL;
  let response;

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

  let responseBody;

  try {
    responseBody = await response.json();
  } catch (error) {
    throw new EmbeddingServiceError(
      "Ollama повернула некоректну відповідь для embedding.",
      502,
    );
  }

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
}
