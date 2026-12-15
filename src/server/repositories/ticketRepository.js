import {
  sortTicketsByStatusAndNewest,
  Ticket,
} from "../models/ticket.js";

function getSupabaseConfig() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY environment variables are required.",
    );
  }

  return { url: url.replace(/\/$/, ""), key };
}

async function request(path, options = {}) {
  const { url, key } = getSupabaseConfig();
  const response = await fetch(`${url}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const text = await response.text();
  const body = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const message =
      typeof body?.message === "string"
        ? body.message
        : `Supabase request failed with status ${response.status}.`;
    throw new Error(message);
  }

  return body;
}

export async function createTicket(input) {
  const rows = await request("Tickets", {
    method: "POST",
    headers: {
      Prefer: "return=representation",
    },
    body: JSON.stringify(input),
  });

  return new Ticket(rows[0]);
}

export async function updateTicket(id, input) {
  const rows = await request(`Tickets?Id=eq.${encodeURIComponent(id)}`, {
    method: "PATCH",
    headers: {
      Prefer: "return=representation",
    },
    body: JSON.stringify(input),
  });

  if (rows.length === 0) {
    return null;
  }

  return new Ticket(rows[0]);
}

export async function deleteTicket(id) {
  const rows = await request(`Tickets?Id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: {
      Prefer: "return=representation",
    },
  });

  return rows.length > 0;
}

export async function getTickets() {
  const rows = await request("Tickets?select=Id,Title,Description,Status&order=Id.desc");
  return sortTicketsByStatusAndNewest(rows.map((row) => new Ticket(row)));
}
