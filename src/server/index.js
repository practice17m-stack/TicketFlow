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
import {
  MAX_QUESTION_LENGTH,
  MAX_TICKET_TEXT_LENGTH,
  validateAiText,
} from "./services/aiRequestLimits.js";
import { createRateLimiter } from "./services/rateLimiter.js";
import {
  isAi1EvaluationAvailable,
  runAi1Evaluation,
} from "./services/ai1Evaluation.js";

const port = Number(process.env.PORT) || 3001;
const aiRateLimiter = createRateLimiter({
  limit: 10,
  windowMs: 60_000,
});
const aiEndpointPaths = new Set([
  "/api/ai/classify-ticket",
  "/api/ai/reindex",
  "/api/ai/ask",
  "/api/ai/agent",
]);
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

function sendJson(request, response, statusCode, body, headers = {}) {
  const allowedOrigin = getAllowedOrigin(request);
  response.writeHead(statusCode, {
    ...(allowedOrigin ? { "Access-Control-Allow-Origin": allowedOrigin } : {}),
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Content-Type": "application/json; charset=utf-8",
    ...headers,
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
    request.method === "GET" &&
    request.url === "/api/dev/ai1-evaluation"
  ) {
    if (!isAi1EvaluationAvailable(process.env.NODE_ENV)) {
      sendJson(request, response, 404, { error: "Маршрут не знайдено." });
      return;
    }

    try {
      const report = await runAi1Evaluation();
      sendJson(request, response, 200, report);
    } catch (error) {
      console.error("AI-1 evaluation failed", {
        errorType: error?.name ?? "UnknownError",
      });
      sendJson(request, response, 503, {
        error: "Не вдалося запустити оцінювання AI-1.",
      });
    }
    return;
  }

  if (
    request.method === "POST" &&
    aiEndpointPaths.has(request.url)
  ) {
    const clientKey = request.socket.remoteAddress ?? "unknown";
    const rateLimit = aiRateLimiter(clientKey);

    if (!rateLimit.allowed) {
      sendJson(
        request,
        response,
        429,
        { error: "Забагато запитів, спробуйте за хвилину" },
        { "Retry-After": "60" },
      );
      return;
    }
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

    const textValidation = validateAiText(
      text,
      MAX_TICKET_TEXT_LENGTH,
      "Текст заявки",
    );

    if (textValidation.error) {
      sendJson(request, response, 400, {
        error: textValidation.error,
      });
      return;
    }

    try {
      const classification = await classifyTicket(textValidation.value);
      sendJson(request, response, 200, classification);
    } catch (error) {
      if (error instanceof AiServiceError) {
        logAiError(error);
        sendJson(request, response, 503, {
          error: "AI-функція тимчасово недоступна.",
        });
        return;
      }

      logAiError(error);
      sendJson(request, response, 503, {
        error: "AI-функція тимчасово недоступна.",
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

    if (!input || typeof input !== "object" || Array.isArray(input)) {
      sendJson(request, response, 400, {
        error: "Надішліть запитання у полі question.",
      });
      return;
    }

    const questionValidation = validateAiText(
      input.question,
      MAX_QUESTION_LENGTH,
      "Запитання",
    );

    if (questionValidation.error) {
      sendJson(request, response, 400, {
        error: questionValidation.error,
      });
      return;
    }

    try {
      const result = await askQuestion(questionValidation.value);
      sendJson(request, response, 200, result);
    } catch (error) {
      sendAiError(request, response, error, "Не вдалося відповісти на запитання.");
    }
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

    const requestValidation = validateAiText(
      input.text,
      MAX_QUESTION_LENGTH,
      "Текст запиту",
    );

    if (requestValidation.error) {
      sendJson(request, response, 400, {
        error: requestValidation.error,
      });
      return;
    }

    try {
      const result = await runAgent(requestValidation.value);
      sendJson(request, response, 200, result);
    } catch (error) {
      if (error instanceof AgentServiceError) {
        logAiError(error);
        sendJson(request, response, 503, {
          error: "AI-функція тимчасово недоступна.",
        });
        return;
      }

      logAiError(error);
      sendJson(request, response, 503, {
        error: "AI-функція тимчасово недоступна.",
      });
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

function logAiError(error) {
  console.error("AI request failed", {
    errorType: error?.name ?? "UnknownError",
    statusCode: error?.statusCode,
  });
}

function sendAiError(request, response, error, fallbackMessage) {
  logAiError(error);
  sendJson(request, response, 503, {
    error: fallbackMessage,
  });
}

server.listen(port, () => {
  console.log(`TicketFlow server is running on http://localhost:${port}`);
});
