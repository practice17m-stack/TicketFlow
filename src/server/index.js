import http from "node:http";
import {
  TICKET_STATUSES,
  validateTicketInput,
} from "./models/ticket.js";
import { getTickets } from "./repositories/ticketRepository.js";
import {
  createTicket,
  deleteTicket,
  updateTicket,
} from "./services/ticketService.js";
import { AiServiceError, classifyTicket } from "./services/aiService.js";
import {
  AgentServiceError,
  runAgent,
} from "./services/agentService.js";
import { askQuestion, reindexAllTickets } from "./services/ragService.js";

const port = Number(process.env.PORT) || 3001;
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS ??
    "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

function getAllowedOrigin(request) {
  const origin = request.headers.origin;
  return origin && allowedOrigins.has(origin) ? origin : null;
}

function sendJson(request, response, statusCode, body) {
  const allowedOrigin = getAllowedOrigin(request);
  response.writeHead(statusCode, {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Vary": "Origin",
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
    sendJson(request, response, 204, {});
    return;
  }

  if (request.method === "GET" && request.url === "/api/health") {
    sendJson(request, response, 200, { status: "ok" });
    return;
  }

  if (request.method === "GET" && request.url === "/api/ticket-statuses") {
    sendJson(request, response, 200, [...TICKET_STATUSES]);
    return;
  }

  if (
    request.method === "POST" &&
    request.url === "/api/ai/classify-ticket"
  ) {
    let input;

    try {
      input = await readJson(request);
    } catch {
      sendJson(request, response, 400, {
        error: "Некоректне тіло запиту. Надішліть валідний JSON.",
      });
      return;
    }

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      sendJson(request, response, 400, {
        error: "Надішліть текст заявки у полі text або title/description.",
      });
      return;
    }

    const text =
      (typeof input.text === "string" && input.text.trim()) ||
      [
        typeof input.title === "string" ? input.title.trim() : "",
        typeof input.description === "string"
          ? input.description.trim()
          : "",
      ]
        .filter(Boolean)
        .join("\n");

    if (!text) {
      sendJson(request, response, 400, {
        error: "Текст заявки не може бути порожнім.",
      });
      return;
    }

    try {
      const classification = await classifyTicket(text);
      sendJson(request, response, 200, classification);
    } catch (error) {
      if (error instanceof AiServiceError) {
        sendJson(request, response, error.statusCode, { error: error.message });
        return;
      }

      console.error(error);
      sendJson(request, response, 500, {
        error: "Не вдалося класифікувати заявку.",
      });
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/ai/reindex") {
    try {
      const processed = await reindexAllTickets();
      sendJson(request, response, 200, { processed });
    } catch (error) {
      sendAiError(request, response, error, "Не вдалося переіндексувати заявки.");
    }
    return;
  }

  if (request.method === "POST" && request.url === "/api/ai/ask") {
    let input;

    try {
      input = await readJson(request);
    } catch {
      sendJson(request, response, 400, {
        error: "Некоректне тіло запиту. Надішліть валідний JSON.",
      });
      return;
    }

    if (request.method === "POST" && request.url === "/api/ai/agent") {
      let input;

      try {
        input = await readJson(request);
      } catch {
        sendJson(request, response, 400, {
          error: "Некоректне тіло запиту. Надішліть валідний JSON.",
        });
        return;
      }

      if (
        !input ||
        typeof input !== "object" ||
        Array.isArray(input) ||
        typeof input.text !== "string" ||
        !input.text.trim()
      ) {
        sendJson(request, response, 400, {
          error: "Текст запиту не може бути порожнім.",
        });
        return;
      }

      try {
        const result = await runAgent(input.text);
        sendJson(request, response, 200, result);
      } catch (error) {
        if (error instanceof AgentServiceError) {
          sendJson(request, response, error.statusCode, {
            error: error.message,
          });
          return;
        }

        console.error(error);
        sendJson(request, response, 500, {
          error: "Не вдалося виконати запит AI-агента.",
        });
      }
      return;
    }

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      sendJson(request, response, 400, {
        error: "Надішліть запитання у полі question.",
      });
      return;
    }

    try {
      const result = await askQuestion(input.question);
      sendJson(request, response, 200, result);
    } catch (error) {
      sendAiError(request, response, error, "Не вдалося відповісти на запитання.");
    }
    return;
  }

  if (request.method === "GET" && request.url === "/api/tickets") {
    try {
      const tickets = await getTickets();
      sendJson(request, response, 200, tickets);
    } catch (error) {
      console.error(error);
      sendJson(request, response, 502, {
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
      sendJson(request, response, 400, { error: error.message });
      return;
    }

    const validation = validateTicketInput(input);

    if (validation.errors) {
      sendJson(request, response, 400, { error: validation.errors.join(" ") });
      return;
    }

    try {
      const ticket = await createTicket(validation.value);
      sendJson(request, response, 201, ticket);
    } catch (error) {
      console.error(error);
      sendJson(request, response, 502, {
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
      sendJson(request, response, 400, { error: error.message });
      return;
    }

    const validation = validateTicketInput(input);

    if (validation.errors) {
      sendJson(request, response, 400, { error: validation.errors.join(" ") });
      return;
    }

    try {
      const ticket = await updateTicket(updateMatch[1], validation.value);

      if (!ticket) {
        sendJson(request, response, 404, { error: "Заявку не знайдено." });
        return;
      }

      sendJson(request, response, 200, ticket);
    } catch (error) {
      console.error(error);
      sendJson(request, response, 502, {
        error: "Не вдалося оновити заявку.",
      });
    }
    return;
  }

  if (request.method === "DELETE" && updateMatch) {
    try {
      const deleted = await deleteTicket(updateMatch[1]);

      if (!deleted) {
        sendJson(request, response, 404, { error: "Заявку не знайдено." });
        return;
      }

      sendJson(request, response, 204, {});
    } catch (error) {
      console.error(error);
      sendJson(request, response, 502, {
        error: "Не вдалося видалити заявку.",
      });
    }
    return;
  }

  sendJson(request, response, 404, { error: "Маршрут не знайдено." });
});

function sendAiError(request, response, error, fallbackMessage) {
  const statusCode = [400, 502, 503, 504].includes(error?.statusCode)
    ? error.statusCode
    : 503;

  if (statusCode === 503 && error?.statusCode !== 503) {
    console.error(error);
  }

  sendJson(request, response, statusCode, {
    error: error?.statusCode === statusCode ? error.message : fallbackMessage,
  });
}

server.listen(port, () => {
  console.log(`TicketFlow server is running on http://localhost:${port}`);
});
