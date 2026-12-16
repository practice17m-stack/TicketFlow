import assert from "node:assert/strict";
import test from "node:test";
import { askQuestion, RagServiceError } from "../services/ragService.js";

test("rejects an empty RAG question before calling external services", async () => {
  await assert.rejects(
    askQuestion("   "),
    (error) => error instanceof RagServiceError && error.statusCode === 400,
  );
});
