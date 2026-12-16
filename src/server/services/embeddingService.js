export const EMBEDDING_DIMENSIONS = 768;

const DEFAULT_OLLAMA_ENDPOINT = "http://localhost:11434";
const DEFAULT_OLLAMA_EMBEDDING_MODEL = "embeddinggemma";
const OLLAMA_TIMEOUT_MS = 120_000;

export class EmbeddingServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "EmbeddingServiceError";
    this.statusCode = statusCode;
  }
}

function isTimeoutError(error) {
  return error?.name === "TimeoutError" || error?.name === "AbortError";
}

export async function embedText(text) {
  if (typeof text !== "string" || !text.trim()) {
    throw new EmbeddingServiceError("Текст для embedding не може бути порожнім.", 400);
  }

  const endpoint = (
    process.env.OLLAMA_ENDPOINT || DEFAULT_OLLAMA_ENDPOINT
  ).replace(/\/+$/, "");
  const model =
    process.env.OLLAMA_EMBEDDING_MODEL || DEFAULT_OLLAMA_EMBEDDING_MODEL;
  let response;

  try {
    response = await fetch(`${endpoint}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
      body: JSON.stringify({ model, input: text }),
    });
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new EmbeddingServiceError(
        "Створення embedding перевищило час очікування.",
        504,
      );
    }

    throw new EmbeddingServiceError(
      "Сервіс Ollama для embedding тимчасово недоступний.",
      503,
    );
  }

  if (!response.ok) {
    throw new EmbeddingServiceError(
      "Сервіс Ollama для embedding тимчасово недоступний.",
      503,
    );
  }

  let responseBody;

  try {
    responseBody = await response.json();
  } catch (error) {
    if (isTimeoutError(error)) {
      throw new EmbeddingServiceError(
        "Створення embedding перевищило час очікування.",
        504,
      );
    }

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
