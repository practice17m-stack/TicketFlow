# TicketFlow

TicketFlow is a support-ticket management application with AI features for prioritizing requests, finding answers from resolved tickets, and assisting support agents.

![Main screen](docs/screenshots/main.png)

## Features

- Full ticket CRUD: create, view, update, and delete support tickets, with status filtering in the client.
- Automatic priority classification: Ollama assigns a category and priority to a ticket from its title and description.
- RAG search for resolved tickets: embeddings retrieve relevant indexed records, and the model answers from that retrieved context.
- Tool-calling AI agent: `search_tickets` searches the vector store first, falls back to repository term scoring, and allows only validated, safe ticket actions.
- AI protection: a 10-request-per-minute rate limit, input-length limits, prompt-data tags, system security rules, and bounded model output.

## Tech stack

- Frontend: React 19.3.1 and Vite 8.4.4
- Backend: Node.js ES modules with the built-in `node:http` server
- Ticket storage: Supabase REST API with an in-memory fallback
- RAG storage: PostgreSQL, `pg` 8.23.1, and pgvector
- AI: local Ollama with `qwen3:4b-instruct` and `embeddinggemma`
- Tests: Node.js built-in test runner (`node --test`)

## How to run

From the repository root:

```powershell
cd src
npm install
Copy-Item .env.example .env
```

Edit `src/.env`:

- Set `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to use Supabase. If both are missing, the server uses its in-memory fallback.
- Set `OLLAMA_ENDPOINT`, `OLLAMA_CHAT_MODEL`, and `OLLAMA_EMBEDDING_MODEL` for your Ollama installation.
- Set `RAG_DATABASE_URL` to your local PostgreSQL/pgvector database.

Download the models used by the application:

```powershell
ollama pull qwen3:4b-instruct
ollama pull embeddinggemma
```

Start the server and client in separate terminals:

```powershell
cd src
npm run dev:server
```

```powershell
cd src
npm run dev:client
```

The client is available at `http://localhost:5173`, and the server health endpoint is available at `http://localhost:3001/api/health`.

## Tests

Run the server test suite from `src/`:

```powershell
npm test --workspace=server
```

## What I learned

- Built a tool-calling AI agent with safe actions and a repository-scoring fallback when vector search is unavailable.
- Implemented RAG with embeddings, pgvector retrieval, and answers grounded in indexed ticket context.
- Added guardrails and rate limiting, including input limits, prompt-data tagging, security rules, and a 10-request-per-minute limit.

## Author

Mariia Slokhyniak - [GitHub](https://github.com/practice17m-stack) - [Portfolio](https://practice17m-stack.github.io)
