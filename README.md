# TicketFlow

Застосунок для користувачів, які подають звернення, та працівників служби підтримки, які опрацьовують заявки. Допомагає вести єдиний список заявок, не губити деталі проблем, швидко визначати категорію й пріоритет звернення та знаходити рішення за попередніми випадками.

## MVP features
- Створення нової заявки (назва, опис, статус)
- Перегляд списку заявок
- Редагування заявки (оновлення опису або статусу)
- Видалення заявки зі списку
- Фільтрація заявок за статусом
- Автоматичне визначення категорії та пріоритету заявки за допомогою AI

## AI features (planned)
- Визначення категорії та пріоритету заявки за її текстом (входить у MVP)
- Відповіді на запитання за базою вирішених заявок
- Пошук схожої вирішеної заявки з пропозицією рішення або зміна статусу на «Потребує уваги»

## Technologies
- Client: React
- Server: Node.js
- Database: Supabase
- AI service: визначимо на 4 дні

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

## Database migration

The initial Ticket table is defined in
`src/supabase/migrations/20261215203000_create_tickets.sql`. Apply it to the
Supabase project through the Supabase SQL editor or the Supabase CLI.

Copy `src/.env.example` to `src/.env` and set `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` to use Supabase. The service role key is only used
by the Node.js server and must not be exposed to the React client.

If either Supabase variable is missing, the server uses an in-memory fallback.
The fallback starts with four demonstration tickets and keeps data until the
server restarts.