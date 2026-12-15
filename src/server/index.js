import http from "node:http";
import { validateTicketInput } from "./models/ticket.js";
import {
  createTicket,
  deleteTicket,
  getTickets,
  updateTicket,
} from "./repositories/ticketRepository.js";

const port = Number(process.env.PORT) || 3001;

function sendJson(response, statusCode, body) {
  response.writeHead(statusCode, {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
  });
  response.end(JSON.stringify(body));
}

async function readJson(request) {
  let body = "";

  for await (const chunk of request) {
    body += chunk;

    if (body.length > 1_000_000) {
      throw new Error("Request body is too large.");
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    throw new Error("Request body must contain valid JSON.");
  }
}

const server = http.createServer(async (request, response) => {
  if (request.method === "OPTIONS") {
    sendJson(response, 204, {});
    return;
  }

  if (request.method === "GET" && request.url === "/api/health") {
    sendJson(response, 200, { status: "ok" });
    return;
  }

  if (request.method === "GET" && request.url === "/api/tickets") {
    try {
      const tickets = await getTickets();
      sendJson(response, 200, tickets);
    } catch (error) {
      console.error(error);
      sendJson(response, 502, {
        error: "Не вдалося завантажити заявки.",
      });
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/tickets") {
    let input;

    try {
      input = await readJson(request);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return;
    }

    const validation = validateTicketInput(input);

    if (validation.errors) {
      sendJson(response, 400, { error: validation.errors.join(" ") });
      return;
    }

    try {
      const ticket = await createTicket(validation.value);
      sendJson(response, 201, ticket);
    } catch (error) {
      console.error(error);
      sendJson(response, 502, {
        error: "Не вдалося створити заявку.",
      });
    }
    return;
  }

  const updateMatch = request.url?.match(/^\/api\/tickets\/([1-9]\d*)$/);

  if (request.method === "PATCH" && updateMatch) {
    let input;

    try {
      input = await readJson(request);
    } catch (error) {
      sendJson(response, 400, { error: error.message });
      return;
    }

    const validation = validateTicketInput(input);

    if (validation.errors) {
      sendJson(response, 400, { error: validation.errors.join(" ") });
      return;
    }

    try {
      const ticket = await updateTicket(updateMatch[1], validation.value);

      if (!ticket) {
        sendJson(response, 404, { error: "Заявку не знайдено." });
        return;
      }

      sendJson(response, 200, ticket);
    } catch (error) {
      console.error(error);
      sendJson(response, 502, {
        error: "Не вдалося оновити заявку.",
      });
    }
    return;
  }

  if (request.method === "DELETE" && updateMatch) {
    try {
      const deleted = await deleteTicket(updateMatch[1]);

      if (!deleted) {
        sendJson(response, 404, { error: "Заявку не знайдено." });
        return;
      }

      sendJson(response, 204, {});
    } catch (error) {
      console.error(error);
      sendJson(response, 502, {
        error: "Не вдалося видалити заявку.",
      });
    }
    return;
  }

  sendJson(response, 404, { error: "Not found" });
});

server.listen(port, () => {
  console.log(`TicketFlow server is running on http://localhost:${port}`);
});
