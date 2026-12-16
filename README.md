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
- Планується: відповіді на запитання за базою вирішених заявок
- Планується: пошук схожої вирішеної заявки з пропозицією рішення або зміна статусу на «Потребує уваги»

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