function toFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : null;
}

export function extractTokenCounts(responseBody) {
  const usage = responseBody?.usage;
  const inputTokens =
    toFiniteNumber(responseBody?.prompt_eval_count) ??
    toFiniteNumber(usage?.input_tokens) ??
    toFiniteNumber(usage?.prompt_tokens) ??
    toFiniteNumber(usage?.prompt_eval_count) ??
    toFiniteNumber(usage?.inputTokens);
  const outputTokens =
    toFiniteNumber(responseBody?.eval_count) ??
    toFiniteNumber(usage?.output_tokens) ??
    toFiniteNumber(usage?.completion_tokens) ??
    toFiniteNumber(usage?.eval_count) ??
    toFiniteNumber(usage?.outputTokens);

  return { inputTokens, outputTokens };
}

export function logModelCall(
  {
    feature = "model",
    durationMs,
    inputTokens = null,
    outputTokens = null,
    status,
  },
  logger = console,
) {
  logger.info(
    JSON.stringify({
      feature,
      durationMs,
      inputTokens,
      outputTokens,
      status,
    }),
  );
}
