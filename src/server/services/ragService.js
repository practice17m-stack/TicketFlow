import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getTickets } from "../repositories/ticketRepository.js";
import { generateAnswer } from "./aiService.js";
import { embedText } from "./embeddingService.js";
import { reindexTickets, searchSimilar } from "./vectorStore.js";
import { wrapPromptData } from "./promptData.js";

const SYSTEM_PROMPT_PATH = resolve(
  dirname(fileURLToPath(import.meta.url)),
  "../prompts/ai2-system.txt",
);
const SEARCH_TOP_K = 3;

export class RagServiceError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "RagServiceError";
    this.statusCode = statusCode;
  }
}

export async function reindexAllTickets() {
  let tickets;

  try {
    tickets = await getTickets();
  } catch {
    throw new RagServiceError(
      "Не вдалося завантажити заявки для переіндексації.",
      503,
    );
  }

  return reindexTickets(tickets, { embedText });
}

export async function askQuestion(question) {
  if (typeof question !== "string" || !question.trim()) {
    throw new RagServiceError("Запитання не може бути порожнім.", 400);
  }

  let systemPrompt;
  try {
    systemPrompt = await readFile(SYSTEM_PROMPT_PATH, "utf8");
  } catch {
    throw new RagServiceError(
      "Не вдалося завантажити системний промпт AI-2.",
      503,
    );
  }

  const embedding = await embedText(question.trim(), "ai-2");
  const matches = await searchSimilar(embedding, SEARCH_TOP_K);
  const context = matches
    .map((match, index) => `[${index + 1}] ${match.content}`)
    .join("\n\n");
  const userPrompt = [
    wrapPromptData("context", context || "(no indexed ticket fragments)"),
    wrapPromptData("question", question.trim()),
  ].join("\n");
  const answer = await generateAnswer(systemPrompt, userPrompt, "ai-2");

  return {
    answer,
    sources: matches.map((match, index) => ({
      number: index + 1,
      ticketId: match.ticketId,
      title: match.title,
      status: match.status,
      distance: Number(match.distance),
    })),
  };
}
