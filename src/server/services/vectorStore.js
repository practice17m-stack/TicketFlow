import pg from "pg";
import { EMBEDDING_DIMENSIONS } from "./embeddingService.js";

const { Pool } = pg;
const DEFAULT_DATABASE_URL =
  "postgresql://postgres:postgres@localhost:5434/postgres";
const TABLE_NAME = "record_embeddings";

let pool;
let schemaInitialization;

export class VectorStoreError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "VectorStoreError";
    this.statusCode = statusCode;
  }
}

function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.RAG_DATABASE_URL || DEFAULT_DATABASE_URL,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (error) => {
      console.error(
        "Unexpected error from the vector store connection pool:",
        error,
      );
    });
  }

  return pool;
}

function toVectorStoreError(error) {
  if (error instanceof VectorStoreError) {
    return error;
  }

  if (
    error?.code === "ECONNREFUSED" ||
    error?.code === "ETIMEDOUT" ||
    error?.code?.startsWith("08")
  ) {
    return new VectorStoreError(
      "Векторне сховище тимчасово недоступне.",
      503,
    );
  }

  return new VectorStoreError(
    "Не вдалося виконати операцію у векторному сховищі.",
    500,
  );
}

async function ensureVectorStore() {
  if (!schemaInitialization) {
    schemaInitialization = (async () => {
      const database = getPool();
      await database.query("CREATE EXTENSION IF NOT EXISTS vector");
      await database.query(`
        CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
          ticket_id bigint,
          record_id text,
          title text,
          description text,
          status text,
          content text,
          embedding vector(${EMBEDDING_DIMENSIONS}),
          updated_at timestamptz DEFAULT now()
        )
      `);
      await database.query(`
        ALTER TABLE ${TABLE_NAME}
          ADD COLUMN IF NOT EXISTS ticket_id bigint,
          ADD COLUMN IF NOT EXISTS record_id text,
          ADD COLUMN IF NOT EXISTS title text,
          ADD COLUMN IF NOT EXISTS description text,
          ADD COLUMN IF NOT EXISTS status text,
          ADD COLUMN IF NOT EXISTS content text,
          ADD COLUMN IF NOT EXISTS embedding vector(${EMBEDDING_DIMENSIONS}),
          ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now()
      `);
      await database.query(`
        CREATE UNIQUE INDEX IF NOT EXISTS record_embeddings_ticket_id_uidx
          ON ${TABLE_NAME} (ticket_id)
      `);
    })();
  }

  try {
    await schemaInitialization;
  } catch (error) {
    schemaInitialization = undefined;
    throw toVectorStoreError(error);
  }
}

function getTicketId(ticket) {
  const id = String(ticket?.Id ?? "");

  if (!/^[1-9]\d*$/.test(id)) {
    throw new VectorStoreError("Заявка має містити коректний Id.", 400);
  }

  return id;
}

export function formatTicketText(ticket) {
  if (!ticket || typeof ticket !== "object") {
    throw new VectorStoreError("Передано некоректну заявку.", 400);
  }

  return [
    `Title: ${ticket.Title ?? ""}`,
    `Description: ${ticket.Description ?? ""}`,
    `Status: ${ticket.Status ?? ""}`,
  ].join("\n");
}

function serializeEmbedding(embedding) {
  if (
    !Array.isArray(embedding) ||
    embedding.length !== EMBEDDING_DIMENSIONS ||
    !embedding.every((value) => Number.isFinite(value))
  ) {
    throw new VectorStoreError(
      `Embedding має бути масивом із ${EMBEDDING_DIMENSIONS} числових значень.`,
      400,
    );
  }

  return `[${embedding.join(",")}]`;
}

function getTicketRow(ticket, embedding) {
  return {
    id: getTicketId(ticket),
    title: String(ticket.Title ?? ""),
    description: String(ticket.Description ?? ""),
    status: String(ticket.Status ?? ""),
    content: formatTicketText(ticket),
    embedding: serializeEmbedding(embedding),
  };
}

async function writeTicket(database, row) {
  await database.query(
    `
      INSERT INTO ${TABLE_NAME}
        (ticket_id, record_id, title, description, status, content, embedding, updated_at)
      VALUES ($1, $2, $3, $4, $5, $6, $7::vector, now())
      ON CONFLICT (ticket_id) DO UPDATE SET
        record_id = EXCLUDED.record_id,
        title = EXCLUDED.title,
        description = EXCLUDED.description,
        status = EXCLUDED.status,
        content = EXCLUDED.content,
        embedding = EXCLUDED.embedding,
        updated_at = now()
    `,
    [
      row.id,
      row.id,
      row.title,
      row.description,
      row.status,
      row.content,
      row.embedding,
    ],
  );
}

export async function upsertTicket(ticket, embedding) {
  const row = getTicketRow(ticket, embedding);
  await ensureVectorStore();

  try {
    await writeTicket(getPool(), row);
  } catch (error) {
    throw toVectorStoreError(error);
  }
}

export async function deleteTicket(ticketId) {
  const id = getTicketId({ Id: ticketId });
  await ensureVectorStore();

  try {
    const result = await getPool().query(
      `DELETE FROM ${TABLE_NAME} WHERE ticket_id = $1`,
      [id],
    );
    return result.rowCount > 0;
  } catch (error) {
    throw toVectorStoreError(error);
  }
}

export async function reindexTickets(tickets, embeddingService) {
  if (!Array.isArray(tickets)) {
    throw new VectorStoreError(
      "Список заявок для індексації має бути масивом.",
      400,
    );
  }

  const rows = [];
  for (const ticket of tickets) {
    const content = formatTicketText(ticket);
    const embedding = await embeddingService.embedText(content);
    rows.push(getTicketRow(ticket, embedding));
  }

  await ensureVectorStore();
  let client;

  try {
    client = await getPool().connect();
    await client.query("BEGIN");
    await client.query(`DELETE FROM ${TABLE_NAME}`);
    for (const row of rows) {
      await writeTicket(client, row);
    }
    await client.query("COMMIT");
    return rows.length;
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error(
          "Failed to roll back vector reindex transaction:",
          rollbackError,
        );
      }
    }
    throw toVectorStoreError(error);
  } finally {
    client?.release();
  }
}

export async function searchSimilar(embedding, topK = 5) {
  const serializedEmbedding = serializeEmbedding(embedding);
  if (!Number.isInteger(topK) || topK < 1 || topK > 100) {
    throw new VectorStoreError("Значення topK має бути від 1 до 100.", 400);
  }

  await ensureVectorStore();

  try {
    const result = await getPool().query(
      `
        SELECT
          ticket_id AS "ticketId",
          title,
          description,
          status,
          content,
          embedding <=> $1::vector AS distance
        FROM ${TABLE_NAME}
        WHERE ticket_id IS NOT NULL AND title IS NOT NULL
        ORDER BY embedding <=> $1::vector
        LIMIT $2
      `,
      [serializedEmbedding, topK],
    );
    return result.rows;
  } catch (error) {
    throw toVectorStoreError(error);
  }
}
