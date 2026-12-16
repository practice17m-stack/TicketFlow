import assert from "node:assert/strict";
import test from "node:test";
import {
  formatTicketText,
  searchSimilar,
  upsertTicket,
  VectorStoreError,
} from "../services/vectorStore.js";

test("formats a ticket as one text fragment", () => {
  assert.equal(
    formatTicketText({
      Title: "Cannot sign in",
      Description: "Login returns an error.",
      Status: "нова",
    }),
    "Title: Cannot sign in\nDescription: Login returns an error.\nStatus: нова",
  );
});

test("rejects an embedding with the wrong dimensions before database access", async () => {
  await assert.rejects(
    upsertTicket(
      { Id: 1, Title: "Ticket", Description: "", Status: "нова" },
      [0.1, 0.2],
    ),
    (error) => error instanceof VectorStoreError && error.statusCode === 400,
  );
});

test("rejects an invalid top-k value before database access", async () => {
  await assert.rejects(
    searchSimilar(Array(768).fill(0.1), 0),
    (error) => error instanceof VectorStoreError && error.statusCode === 400,
  );
});
