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
        "Search existing support tickets by meaning and return matching ticket IDs, titles, descriptions, and statuses.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "The support-ticket text to search for.",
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
        "Create a support ticket after validating its title, description, and status.",
      parameters: {
        type: "object",
        properties: {
          title: {
            type: "string",
            description: "The ticket title.",
            maxLength: 200,
          },
          description: {
            type: "string",
            description: "The ticket description.",
            maxLength: 5000,
          },
          status: {
            type: "string",
            enum: CREATE_STATUSES,
            description: "The ticket status.",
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
      return vectorMatches.map(normalizeTicket).filter(Boolean);
    }

    const tickets = await repository.getTickets();
    return searchRepositoryFallback(tickets, trimmedQuery);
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
      } else if (name === "create_ticket") {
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
