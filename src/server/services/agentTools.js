import {
  TICKET_STATUSES,
  validateTicketInput,
} from "../models/ticket.js";
import { getTickets } from "../repositories/ticketRepository.js";
import { embedText } from "./embeddingService.js";
import { createTicket as createTicketWithIndex } from "./ticketService.js";
import { searchSimilar } from "./vectorStore.js";

const ATTENTION_STATUS = "Потребує уваги";
const CREATE_STATUSES = [...TICKET_STATUSES, ATTENTION_STATUS];
const SEARCH_TOP_K = 5;

export const agentToolDefinitions = [
  {
    type: "function",
    function: {
      name: "get_today",
      description:
        "Return the current local date in yyyy-MM-dd format.",
      parameters: {
        type: "object",
        properties: {},
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_tickets",
      description:
        "MANDATORY FIRST TOOL CALL: Call this tool before any text answer for requests about existing tickets, printers, errors, or problems. Do not answer without this call. Put the user's problem text in query. Return matching ticket IDs, titles, descriptions, and statuses. If the result starts with Error, correct query or explain the error.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Required support-ticket problem text. Copy the user's problem or issue into this field.",
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_ticket",
      description:
        "NEVER call this tool as the first tool in a conversation. Call it only after search_tickets when the user asked to create or find/create a ticket and no semantically similar resolved ticket was found. Do not stop after search. Pass title, description, and status. Use status \"нова\" unless the user specified another allowed status. If the result starts with Error, fix arguments or explain the validation problem. Do not call this tool for read-only requests.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description:
              "Required ticket title. Use a non-empty string of at most 200 characters.",
            maxLength: 200,
          },
          description: {
            type: "string",
            description:
              "Required ticket description. Use a string of at most 5000 characters.",
            maxLength: 5000,
          },
          status: {
            type: "string",
            enum: CREATE_STATUSES,
            description:
              "Required status. Use exactly one of: \"нова\", \"в роботі\", \"вирішена\", or \"Потребує уваги\".",
          },
        },
        required: ["title", "description", "status"],
        additionalProperties: false,
      },
    },
  },
];

function formatDate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function normalizeTicket(ticket) {
  const id = ticket?.ticketId ?? ticket?.Id;
  if (id === undefined || id === null) {
    return null;
  }

  return {
    Id: id,
    Title: ticket?.title ?? ticket?.Title ?? "",
    Description: ticket?.description ?? ticket?.Description ?? "",
    Status: ticket?.status ?? ticket?.Status ?? "",
  };
}

function scoreFallbackTicket(ticket, terms) {
  const text = [
    ticket?.Title ?? "",
    ticket?.Description ?? "",
    ticket?.Status ?? "",
  ]
    .join(" ")
    .toLocaleLowerCase("uk-UA");

  return terms.reduce(
    (score, term) => score + (text.includes(term) ? 1 : 0),
    0,
  );
}

function searchRepositoryFallback(tickets, query) {
  const terms = query
    .toLocaleLowerCase("uk-UA")
    .split(/\s+/)
    .filter(Boolean);

  return tickets
    .map((ticket) => ({
      ticket,
      score: scoreFallbackTicket(ticket, terms),
    }))
    .filter(({ score }) => score > 0)
    .sort((first, second) => second.score - first.score)
    .slice(0, SEARCH_TOP_K)
    .map(({ ticket }) => normalizeTicket(ticket))
    .filter(Boolean);
}

function stringifyResult(result) {
  return typeof result === "string" ? result : JSON.stringify(result);
}

export function createAgentTools(dependencies = {}) {
  const repository = dependencies.ticketRepository ?? { getTickets };
  const embedding = dependencies.embeddingService ?? { embedText };
  const vector = dependencies.vectorStore ?? { searchSimilar };
  const createTicket =
    dependencies.createTicket ?? createTicketWithIndex;
  const now = dependencies.now ?? (() => new Date());
  const actions = [];
  let searchCompleted = false;

  async function searchTickets(query) {
    if (typeof query !== "string" || !query.trim()) {
      throw new Error("Запит для пошуку не може бути порожнім.");
    }

    const trimmedQuery = query.trim();
    let vectorMatches = [];

    try {
      const embeddingVector = await embedding.embedText(trimmedQuery);
      vectorMatches = await vector.searchSimilar(
        embeddingVector,
        SEARCH_TOP_K,
      );
    } catch {
      vectorMatches = [];
    }

    if (vectorMatches.length > 0) {
      return {
        tickets: vectorMatches.map(normalizeTicket).filter(Boolean),
        next_action:
          "Compare the ticket contents with the user's problem. If no similar resolved ticket exists and the user asked to create or find/create a ticket, call create_ticket now.",
      };
    }

    const tickets = await repository.getTickets();
    return {
      tickets: searchRepositoryFallback(tickets, trimmedQuery),
      next_action:
        "Compare the ticket contents with the user's problem. If no similar resolved ticket exists and the user asked to create or find/create a ticket, call create_ticket now.",
    };
  }

  async function execute(name, rawArguments = {}) {
    let args = rawArguments;

    if (typeof rawArguments === "string") {
      try {
        args = JSON.parse(rawArguments);
      } catch {
        const errorResult = "Error: Аргументи інструменту не є валідним JSON.";
        actions.push({
          tool: name,
          arguments: rawArguments,
          result: errorResult,
        });
        return errorResult;
      }
    }

    if (!args || typeof args !== "object" || Array.isArray(args)) {
      const errorResult = "Error: Аргументи інструменту мають бути об'єктом.";
      actions.push({ tool: name, arguments: args, result: errorResult });
      return errorResult;
    }

    let result;

    try {
      if (name === "get_today") {
        result = formatDate(now());
      } else if (name === "search_tickets") {
        result = await searchTickets(args.query);
        searchCompleted = true;
      } else if (name === "create_ticket") {
        if (!searchCompleted) {
          result =
            "Error: Спочатку викликайте search_tickets, а потім create_ticket.";
        } else {
          const validation = validateTicketInput(
            {
              Title: args.title,
              Description: args.description,
              Status: args.status,
            },
            { allowedStatuses: CREATE_STATUSES },
          );

          if (validation.errors) {
            result = `Error: ${validation.errors.join(" ")}`;
          } else {
            const ticket = await createTicket(validation.value);
            result = {
              ticket: normalizeTicket(ticket),
            };
          }
        }
      } else {
        result = `Error: Невідомий інструмент "${String(name)}".`;
      }
    } catch (error) {
      result = `Error: ${
        error?.message ?? "Не вдалося виконати інструмент."
      }`;
    }

    actions.push({ tool: name, arguments: args, result });
    return stringifyResult(result);
  }

  return {
    definitions: agentToolDefinitions,
    actions,
    execute,
  };
}
