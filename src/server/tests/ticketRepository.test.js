import assert from "node:assert/strict";
import test from "node:test";
import {
  createTicket,
  deleteTicket,
  getTickets,
  updateTicket,
} from "../repositories/ticketRepository.js";

test("supports ticket CRUD in memory when Supabase is not configured", async () => {
  const originalUrl = process.env.SUPABASE_URL;
  const originalKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  delete process.env.SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;

  try {
    let tickets = await getTickets();

    assert.deepEqual(
      tickets.map(({ Id }) => Id),
      [4, 1, 2, 3],
    );
    assert.deepEqual(
      tickets.map(({ Status }) => Status),
      ["нова", "нова", "в роботі", "вирішена"],
    );

    const first = await createTicket({
      Title: "Перша заявка",
      Description: "",
      Status: "в роботі",
    });
    const second = await createTicket({
      Title: "Друга заявка",
      Description: "Опис",
      Status: "нова",
    });

    assert.equal(first.Id + 1, second.Id);

    tickets = await getTickets();
    assert.deepEqual(
      tickets.map(({ Id }) => Id),
      [second.Id, 4, 1, first.Id, 2, 3],
    );

    const updated = await updateTicket(second.Id, {
      Title: "Оновлена заявка",
      Description: "Новий опис",
      Status: "вирішена",
      Category: "bug",
      Priority: "high",
    });

    assert.deepEqual({ ...updated }, {
      Id: second.Id,
      Title: "Оновлена заявка",
      Description: "Новий опис",
      Status: "вирішена",
      Category: "bug",
      Priority: "high",
    });

    assert.equal(
      await updateTicket("999", {
        Title: "Неіснуюча заявка",
        Description: "",
        Status: "нова",
      }),
      null,
    );
    assert.equal(await deleteTicket(second.Id), true);
    assert.equal(await deleteTicket(second.Id), false);
    assert.equal(await deleteTicket("999"), false);

    tickets = await getTickets();
    assert.equal(tickets.some(({ Id }) => Id === second.Id), false);
  } finally {
    if (originalUrl === undefined) {
      delete process.env.SUPABASE_URL;
    } else {
      process.env.SUPABASE_URL = originalUrl;
    }

    if (originalKey === undefined) {
      delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    } else {
      process.env.SUPABASE_SERVICE_ROLE_KEY = originalKey;
    }
  }
});
