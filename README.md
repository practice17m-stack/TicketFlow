# TicketFlow

Застосунок для користувачів, які подають звернення, та працівників служби підтримки, які опрацьовують заявки. Допомагає вести єдиний список заявок, не губити деталі проблем, швидко визначати категорію й пріоритет звернення та знаходити рішення за попередніми випадками.

## MVP features
- Створення нової заявки (назва, опис, статус)
- Перегляд списку заявок
- Редагування заявки (оновлення опису або статусу)
- Видалення заявки зі списку
- Фільтрація заявок за статусом
- Автоматичне визначення категорії та пріоритету заявки за допомогою AI

## AI features
- AI-1 (MVP, готово): локальне визначення категорії та пріоритету заявки через Ollama
- AI-2 (готово): відповіді на запитання за базою заявок через embeddings і pgvector
- AI-3 (готово): AI-агент для пошуку заявок, перевірки дати та створення нових заявок

## Technologies
- Client: React
- Server: Node.js
- Database: Supabase
- AI service: Ollama, локальна модель `qwen3:4b-instruct`

## How to run
From the repository root:

```bash
cd src
npm install
```

Start the server and client in separate terminals:

```bash
npm run dev:server
npm run dev:client
```

The client is available at `http://localhost:5173`, and the server health endpoint is
available at `http://localhost:3001/api/health`.

To build the client:

```bash
npm run build
```

## AI-1 setup (local Ollama)

Install and start Ollama, then download the model used by TicketFlow:

```bash
ollama pull qwen3:4b-instruct
```

The server calls the local Ollama API at `http://localhost:11434` by default.
Override `OLLAMA_ENDPOINT` or `OLLAMA_CHAT_MODEL` in `src/.env` if needed; the
defaults are documented in `src/.env.example`. AI-1 classifies a ticket through
`POST /api/ai/classify-ticket`.

## AI-2 setup (local pgvector and Ollama)

AI-2 uses Ollama's `embeddinggemma` model to find relevant ticket records and
`qwen3:4b-instruct` to answer questions from those records. Download the
embedding model locally:

```bash
ollama pull embeddinggemma
```

Start a pgvector container on port `5434`. Enter a password in the local shell;
do not place the password or a credential-bearing database URL in tracked files:

```bash
read -s -p "PostgreSQL password: " POSTGRES_PASSWORD
echo
export POSTGRES_PASSWORD
docker run --name ragdb-ticketflow --env POSTGRES_PASSWORD -p 5434:5432 -d pgvector/pgvector:pg16
unset POSTGRES_PASSWORD
```

Enable the `vector` extension and create the ticket embedding table:

```bash
docker exec -it ragdb-ticketflow psql -U postgres -d postgres -c "CREATE EXTENSION IF NOT EXISTS vector;"
docker exec -it ragdb-ticketflow psql -U postgres -d postgres -c "CREATE TABLE IF NOT EXISTS record_embeddings (ticket_id bigint, record_id text, title text, description text, status text, content text, embedding vector(768), updated_at timestamptz DEFAULT now());"
docker exec -it ragdb-ticketflow psql -U postgres -d postgres -c "CREATE UNIQUE INDEX IF NOT EXISTS record_embeddings_ticket_id_uidx ON record_embeddings (ticket_id);"
```

Configure `OLLAMA_ENDPOINT`, `OLLAMA_CHAT_MODEL`, `OLLAMA_EMBEDDING_MODEL`,
and `RAG_DATABASE_URL` in the untracked `src/.env` file. Use
`OLLAMA_EMBEDDING_MODEL=embeddinggemma`; set `RAG_DATABASE_URL` to the local
PostgreSQL instance using the password chosen in your shell. Keep database
credentials out of the repository. The server also initializes the extension
and table when needed. Use `POST /api/ai/reindex` to index the current tickets,
then ask questions with `POST /api/ai/ask`.

## AI-3 agent

AI-3 виконує запити користувача через локальну Ollama-модель
`qwen3:4b-instruct` і обмежений набір інструментів:

- `get_today` — повертає поточну дату у форматі `yyyy-MM-dd`;
- `search_tickets(query)` — шукає схожі заявки через vector search, а якщо
  vector store недоступний — використовує резервний пошук у репозиторії;
- `create_ticket(title, description, status)` — перевіряє дані за правилами
  застосунку й створює заявку, синхронізуючи vector index.

Агент не має інструмента видалення заявок. Після кожного запиту UI показує
текстову відповідь та список виконаних дій, а потім оновлює список заявок.
Серверний endpoint — `POST /api/ai/agent` із полем `text`.

## Надійність і безпека AI

- Крок 3: Ollama викликається через спільний клієнт із таймаутом 90 секунд, до двох повторних спроб і фоновою індексацією, яка не блокує CRUD заявок.
- Крок 4: AI-виклики обмежено довжиною вводу, `num_predict: 500` та rate limiter на 10 запитів за хвилину з HTTP 429.
- Крок 5: для AI-1, AI-2, AI-3 та embeddings структуровано логуються тривалість, токени й статус без тексту користувача.
- Крок 6: вхідні й інструментальні дані обгорнуті захисними тегами, а системні промпти містять правила `SECURITY` проти prompt injection.
- Крок 7: для AI-1 додано набір із п’яти українських кейсів, правило валідації варіанта 17 і development-only endpoint оцінювання.

## Database migration

The initial Ticket table is defined in
`src/supabase/migrations/20261215203000_create_tickets.sql`. Apply it to the
Supabase project through the Supabase SQL editor or the Supabase CLI. Also apply
`src/supabase/migrations/20261216185700_add_ticket_category_priority.sql` after
the initial migration to add the `Category` and `Priority` fields required by
AI-1.

Copy `src/.env.example` to `src/.env` and set `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` to use Supabase. The service role key is only used
by the Node.js server and must not be exposed to the React client.

If either Supabase variable is missing, the server uses an in-memory fallback.
The fallback starts with four demonstration tickets and keeps data until the
server restarts.