import {
  createTicket as createStoredTicket,
  deleteTicket as deleteStoredTicket,
  updateTicket as updateStoredTicket,
} from "../repositories/ticketRepository.js";
import { embedText } from "./embeddingService.js";
import {
  deleteTicket as deleteVectorTicket,
  formatTicketText,
  upsertTicket as upsertVectorTicket,
} from "./vectorStore.js";

async function indexTicket(ticket) {
  try {
    const embedding = await embedText(formatTicketText(ticket));
    await upsertVectorTicket(ticket, embedding);
  } catch (error) {
    console.error(
      `Could not update vector index for ticket ${ticket.Id}: ${
        error?.message ?? String(error)
      }`,
    );
  }
}

async function removeTicketFromIndex(ticketId) {
  try {
    await deleteVectorTicket(ticketId);
  } catch (error) {
    console.error(
      `Could not remove ticket ${ticketId} from vector index: ${
        error?.message ?? String(error)
      }`,
    );
  }
}

export async function createTicket(input) {
  const ticket = await createStoredTicket(input);
  await indexTicket(ticket);
  return ticket;
}

export async function updateTicket(id, input) {
  const ticket = await updateStoredTicket(id, input);

  if (ticket) {
    await indexTicket(ticket);
  }

  return ticket;
}

export async function deleteTicket(id) {
  const deleted = await deleteStoredTicket(id);
  await removeTicketFromIndex(id);
  return deleted;
}
