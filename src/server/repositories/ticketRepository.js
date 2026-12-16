import {
  sortTicketsByStatusAndNewest,
  Ticket,
} from "../models/ticket.js";

const initialInMemoryTickets = [
  {
    Id: 1,
    Title: "Не надходять листи з підтвердженням",
    Description: "Після реєстрації користувач не отримує лист із підтвердженням.",
    Status: "нова",
  },
  {
    Id: 2,
    Title: "Помилка входу до облікового запису",
    Description: "Користувач бачить помилку 401 після введення правильного пароля.",
    Status: "в роботі",
  },
  {
    Id: 3,
    Title: "Зникла кнопка експорту звіту",
    Description: "Кнопка експорту не відображається у мобільній версії браузера.",
    Status: "вирішена",
  },
  {
    Id: 4,
    Title: "Повільне завантаження списку заявок",
    Description: "Список заявок завантажується довше ніж 10 секунд.",
    Status: "нова",
  },
];

const inMemoryTickets = new Map(
  initialInMemoryTickets.map((ticket) => [
    String(ticket.Id),
    new Ticket(ticket),
  ]),
);
let nextTicketId = initialInMemoryTickets.length + 1;

function isSupabaseConfigured() {
  return Boolean(
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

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
    signal: AbortSignal.timeout(10_000),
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
  if (!isSupabaseConfigured()) {
    const ticket = new Ticket({
      Id: nextTicketId++,
      ...input,
    });

    inMemoryTickets.set(String(ticket.Id), ticket);
    return ticket;
  }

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
  if (!isSupabaseConfigured()) {
    const key = String(id);
    const existingTicket = inMemoryTickets.get(key);

    if (!existingTicket) {
      return null;
    }

    const ticket = new Ticket({
      Id: existingTicket.Id,
      ...input,
    });

    inMemoryTickets.set(key, ticket);
    return ticket;
  }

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
  if (!isSupabaseConfigured()) {
    return inMemoryTickets.delete(String(id));
  }

  const rows = await request(`Tickets?Id=eq.${encodeURIComponent(id)}`, {
    method: "DELETE",
    headers: {
      Prefer: "return=representation",
    },
  });

  return rows.length > 0;
}

export async function getTickets() {
  if (!isSupabaseConfigured()) {
    return sortTicketsByStatusAndNewest([...inMemoryTickets.values()]);
  }

  const rows = await request(
    "Tickets?select=Id,Title,Description,Status,Category,Priority&order=Id.desc",
  );
  return sortTicketsByStatusAndNewest(rows.map((row) => new Ticket(row)));
}
