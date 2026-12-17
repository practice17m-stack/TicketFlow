const OLLAMA_TIMEOUT_MS = 90_000;
const MAX_RETRIES = 2;
const RETRY_DELAYS_MS = [250, 500];

export class OllamaClientError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "OllamaClientError";
    this.statusCode = statusCode;
  }
}

function isTimeoutError(error) {
  return error?.name === "TimeoutError" || error?.name === "AbortError";
}

function isTransientStatus(statusCode) {
  return statusCode === 429 || statusCode >= 500;
}

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function requestOllama(path, body, options = {}) {
  const endpoint = (
    process.env.OLLAMA_ENDPOINT || "http://localhost:11434"
  ).replace(/\/+$/, "");
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const delayImpl = options.delayImpl ?? delay;
  const retryDelays =
    options.retryDelaysMs ?? RETRY_DELAYS_MS;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt += 1) {
    let response;

    try {
      response = await fetchImpl(`${endpoint}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(OLLAMA_TIMEOUT_MS),
        body: JSON.stringify(body),
      });
    } catch (error) {
      const statusCode = isTimeoutError(error) ? 504 : 503;

      if (attempt < MAX_RETRIES) {
        await delayImpl(retryDelays[attempt]);
        continue;
      }

      throw new OllamaClientError(
        isTimeoutError(error)
          ? "Ollama не відповіла вчасно."
          : "Ollama тимчасово недоступна.",
        statusCode,
      );
    }

    if (response.ok) {
      return response;
    }

    const statusCode = response.status;
    const shouldRetry =
      attempt < MAX_RETRIES && isTransientStatus(statusCode);

    if (shouldRetry) {
      await delayImpl(retryDelays[attempt]);
      continue;
    }

    throw new OllamaClientError(
      statusCode === 429
        ? "Ollama повернула 429."
        : "Ollama повернула помилку.",
      statusCode === 429 ? 429 : statusCode >= 500 ? 503 : statusCode,
    );
  }

  throw new OllamaClientError("Ollama тимчасово недоступна.", 503);
}
