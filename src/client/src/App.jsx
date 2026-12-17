import { useEffect, useState } from "react";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3001";
const categories = ["auth", "billing", "bug", "feature", "general"];
const priorities = ["low", "medium", "high"];

async function readResponseJson(response, fallbackMessage) {
  const text = await response.text();

  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(fallbackMessage);
  }
}

async function requestJson(path, options, fallbackMessage) {
  let response;

  try {
    response = await fetch(`${apiUrl}${path}`, options);
  } catch {
    throw new Error(fallbackMessage);
  }

  const body = await readResponseJson(response, fallbackMessage);

  if (!response.ok) {
    const error = new Error(body?.error ?? fallbackMessage);
    error.status = response.status;
    throw error;
  }

  return body;
}

function getAiErrorMessage(error, fallbackMessage) {
  if (error?.status === 503) {
    return "AI-функція тимчасово недоступна, решта застосунку працює";
  }

  if (error?.status === 429) {
    return "Забагато запитів, спробуйте за хвилину";
  }

  return error?.message || fallbackMessage;
}

function App() {
  const [serverStatus, setServerStatus] = useState("Перевірка...");
  const [tickets, setTickets] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("нова");
  const [category, setCategory] = useState("general");
  const [priority, setPriority] = useState("low");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isClassifying, setIsClassifying] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState("нова");
  const [editCategory, setEditCategory] = useState("general");
  const [editPriority, setEditPriority] = useState("low");
  const [isUpdating, setIsUpdating] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [ragQuestion, setRagQuestion] = useState("");
  const [ragResult, setRagResult] = useState(null);
  const [ragError, setRagError] = useState("");
  const [isAsking, setIsAsking] = useState(false);
  const [isReindexing, setIsReindexing] = useState(false);
  const [reindexMessage, setReindexMessage] = useState("");
  const [agentRequest, setAgentRequest] = useState("");
  const [agentResult, setAgentResult] = useState(null);
  const [agentError, setAgentError] = useState("");
  const [isRunningAgent, setIsRunningAgent] = useState(false);

  async function loadTickets() {
    setTickets(
      await requestJson(
        "/api/tickets",
        {},
        "Не вдалося завантажити заявки.",
      ),
    );
  }

  useEffect(() => {
    fetch(`${apiUrl}/api/health`)
      .then((response) => {
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        return response.json();
      })
      .then((data) => setServerStatus(data.status))
      .catch(() => setServerStatus("Сервер недоступний"));
  }, []);

  useEffect(() => {
    loadTickets()
      .catch((fetchError) => setError(fetchError.message));
  }, []);

  useEffect(() => {
    requestJson(
      "/api/ticket-statuses",
      {},
      "Не вдалося завантажити статуси заявок.",
    )
      .then((availableStatuses) => {
        setStatuses(availableStatuses);
        if (availableStatuses.length > 0) {
          setStatus(availableStatuses[0]);
          setEditStatus(availableStatuses[0]);
        }
      })
      .catch((fetchError) => setError(fetchError.message));
  }, []);

  function startEditing(ticket) {
    setError("");
    setEditingId(ticket.Id);
    setEditTitle(ticket.Title);
    setEditDescription(ticket.Description);
    setEditStatus(ticket.Status);
    setEditCategory(ticket.Category);
    setEditPriority(ticket.Priority);
  }

  async function handleClassifyTicket() {
    setError("");
    setIsClassifying(true);

    try {
      const classification = await requestJson(
        "/api/ai/classify-ticket",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ title, description }),
        },
        "Не вдалося визначити категорію та пріоритет. Заповніть їх вручну.",
      );

      setCategory(classification.category);
      setPriority(classification.priority);
    } catch (classifyError) {
      setError(
        getAiErrorMessage(
          classifyError,
          "Не вдалося визначити категорію та пріоритет.",
        ),
      );
    } finally {
      setIsClassifying(false);
    }
  }

  async function handleAsk(event) {
    event.preventDefault();
    setRagError("");
    setReindexMessage("");
    setRagResult(null);

    if (!ragQuestion.trim()) {
      setRagError("Введіть запитання до заявок.");
      return;
    }

    setIsAsking(true);

    try {
      const result = await requestJson(
        "/api/ai/ask",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ question: ragQuestion }),
        },
        "Не вдалося отримати відповідь. Перевірте доступність Ollama та векторного сховища.",
      );
      setRagResult(result);
    } catch (askError) {
      setRagError(
        getAiErrorMessage(
          askError,
          "Не вдалося отримати відповідь.",
        ),
      );
    } finally {
      setIsAsking(false);
    }
  }

  async function handleAgent(event) {
    event.preventDefault();
    setAgentError("");
    setAgentResult(null);

    if (!agentRequest.trim()) {
      setAgentError("Введіть запит до AI-агента.");
      return;
    }

    setIsRunningAgent(true);

    try {
      const result = await requestJson(
        "/api/ai/agent",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ text: agentRequest }),
        },
        "Не вдалося виконати запит AI-агента. Перевірте доступність Ollama.",
      );
      setAgentResult(result);
      await loadTickets();
    } catch (agentRequestError) {
      setAgentError(
        getAiErrorMessage(
          agentRequestError,
          "Не вдалося виконати запит AI-агента.",
        ),
      );
    } finally {
      setIsRunningAgent(false);
    }
  }

  async function handleReindex() {
    setRagError("");
    setReindexMessage("");
    setRagResult(null);
    setIsReindexing(true);

    try {
      const result = await requestJson(
        "/api/ai/reindex",
        { method: "POST" },
        "Не вдалося переіндексувати заявки. Перевірте доступність Ollama та векторного сховища.",
      );
      setReindexMessage(`Переіндексовано заявок: ${result.processed}.`);
    } catch (reindexError) {
      setRagError(
        getAiErrorMessage(
          reindexError,
          "Не вдалося переіндексувати заявки.",
        ),
      );
    } finally {
      setIsReindexing(false);
    }
  }

  async function handleUpdate(event) {
    event.preventDefault();
    setError("");
    setIsUpdating(true);

    try {
      await requestJson(`/api/tickets/${editingId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          Title: editTitle,
          Description: editDescription,
          Status: editStatus,
          Category: editCategory,
          Priority: editPriority,
        }),
      }, "Не вдалося оновити заявку.");

      await loadTickets();
      setEditingId(null);
    } catch (updateError) {
      setError(updateError.message);
    } finally {
      setIsUpdating(false);
    }
  }

  async function handleDelete(id) {
    setError("");
    setDeletingId(id);

    try {
      await requestJson(`/api/tickets/${id}`, {
        method: "DELETE",
      }, "Не вдалося видалити заявку.");

      await loadTickets();
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setIsSubmitting(true);

    try {
      await requestJson("/api/tickets", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          Title: title,
          Description: description,
          Status: status,
          Category: category,
          Priority: priority,
        }),
      }, "Не вдалося створити заявку.");

      await loadTickets();
      setTitle("");
      setDescription("");
      setStatus("нова");
      setCategory("general");
      setPriority("low");
    } catch (submitError) {
      setError(submitError.message);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main>
      <h1>TicketFlow</h1>
      <p>Базовий каркас застосунку служби підтримки.</p>
      <p>Статус сервера: {serverStatus}</p>

      <section>
        <h2>Нова заявка</h2>
        <form onSubmit={handleSubmit}>
          <label htmlFor="title">Назва</label>
          <input
            id="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />

          <label htmlFor="description">Опис</label>
          <textarea
            id="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />

          <button
            type="button"
            onClick={handleClassifyTicket}
            disabled={isClassifying || isSubmitting}
          >
            {isClassifying
              ? "AI визначає категорію та пріоритет..."
              : "Визначити категорію і пріоритет через AI"}
          </button>
          {isClassifying && <p role="status">Аналіз заявки триває...</p>}

          <label htmlFor="category">Категорія</label>
          <select
            id="category"
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            {categories.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <label htmlFor="priority">Пріоритет</label>
          <select
            id="priority"
            value={priority}
            onChange={(event) => setPriority(event.target.value)}
          >
            {priorities.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <label htmlFor="status">Статус</label>
          <select
            id="status"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            {statuses.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={isSubmitting || isClassifying}
          >
            {isSubmitting ? "Збереження..." : "Створити заявку"}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
      </section>

      <section>
        <h2>AI-агент TicketFlow</h2>
        <form onSubmit={handleAgent}>
          <label htmlFor="agent-request">Запит до агента</label>
          <textarea
            id="agent-request"
            value={agentRequest}
            onChange={(event) => setAgentRequest(event.target.value)}
            disabled={isRunningAgent}
          />
          <button type="submit" disabled={isRunningAgent}>
            {isRunningAgent ? "Агент виконує запит..." : "Виконати"}
          </button>
        </form>
        {isRunningAgent && (
          <p role="status">
            Агент може виконувати кілька кроків локальної моделі — це може
            тривати до хвилини.
          </p>
        )}
        {agentError && <p role="alert">{agentError}</p>}
        {agentResult && (
          <div>
            <h3>Відповідь агента</h3>
            <p>{agentResult.answer}</p>
            <h3>Виконані дії</h3>
            {agentResult.actions.length === 0 ? (
              <p>Інструменти не викликалися.</p>
            ) : (
              <ul>
                {agentResult.actions.map((action, index) => (
                  <li key={`${action.tool}-${index}`}>
                    <strong>{action.tool}</strong>
                    <p>
                      Аргументи: {JSON.stringify(action.arguments)}
                    </p>
                    <p>
                      Результат:{" "}
                      {typeof action.result === "string"
                        ? action.result
                        : JSON.stringify(action.result)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section>
        <h2>Запитання до заявок</h2>
        <form onSubmit={handleAsk}>
          <label htmlFor="rag-question">Запитання</label>
          <textarea
            id="rag-question"
            value={ragQuestion}
            onChange={(event) => setRagQuestion(event.target.value)}
            disabled={isAsking || isReindexing}
          />
          <div>
            <button
              type="submit"
              disabled={isAsking || isReindexing}
            >
              {isAsking ? "Шукаю відповідь..." : "Запитати"}
            </button>
            <button
              type="button"
              onClick={handleReindex}
              disabled={isAsking || isReindexing}
            >
              {isReindexing ? "Переіндексація..." : "Переіндексувати заявки"}
            </button>
          </div>
        </form>
        {isAsking && <p role="status">Шукаю відповідь у заявках...</p>}
        {isReindexing && (
          <p role="status">Створюю embeddings і оновлюю індекс...</p>
        )}
        {reindexMessage && <p role="status">{reindexMessage}</p>}
        {ragError && <p role="alert">{ragError}</p>}
        {ragResult && (
          <div>
            <h3>Відповідь</h3>
            <p>{ragResult.answer}</p>
            <h4>Використані джерела</h4>
            {ragResult.sources.length === 0 ? (
              <p>Для відповіді не знайдено відповідних заявок.</p>
            ) : (
              <ul>
                {ragResult.sources.map((source) => (
                  <li key={`${source.number}-${source.ticketId}`}>
                    [{source.number}] Заявка №{source.ticketId}: {source.title}
                    {" — статус: "}
                    {source.status}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section>
        <h2>Заявки</h2>
        {tickets.length === 0 ? (
          <p>Заявок ще немає.</p>
        ) : (
          <ul>
            {tickets.map((ticket) => (
              <li key={ticket.Id}>
                {editingId === ticket.Id ? (
                  <form onSubmit={handleUpdate}>
                    <label htmlFor={`edit-title-${ticket.Id}`}>Назва</label>
                    <input
                      id={`edit-title-${ticket.Id}`}
                      value={editTitle}
                      onChange={(event) => setEditTitle(event.target.value)}
                    />

                    <label htmlFor={`edit-description-${ticket.Id}`}>Опис</label>
                    <textarea
                      id={`edit-description-${ticket.Id}`}
                      value={editDescription}
                      onChange={(event) =>
                        setEditDescription(event.target.value)
                      }
                    />

                    <label htmlFor={`edit-category-${ticket.Id}`}>
                      Категорія
                    </label>
                    <select
                      id={`edit-category-${ticket.Id}`}
                      value={editCategory}
                      onChange={(event) => setEditCategory(event.target.value)}
                    >
                      {categories.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>

                    <label htmlFor={`edit-priority-${ticket.Id}`}>
                      Пріоритет
                    </label>
                    <select
                      id={`edit-priority-${ticket.Id}`}
                      value={editPriority}
                      onChange={(event) => setEditPriority(event.target.value)}
                    >
                      {priorities.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>

                    <label htmlFor={`edit-status-${ticket.Id}`}>Статус</label>
                    <select
                      id={`edit-status-${ticket.Id}`}
                      value={editStatus}
                      onChange={(event) => setEditStatus(event.target.value)}
                    >
                      {statuses.map((option) => (
                        <option key={option} value={option}>
                          {option}
                        </option>
                      ))}
                    </select>

                    <div>
                      <button type="submit" disabled={isUpdating}>
                        {isUpdating ? "Збереження..." : "Зберегти"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        disabled={isUpdating}
                      >
                        Скасувати
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <h3>{ticket.Title}</h3>
                    <p>{ticket.Description || "Опис відсутній."}</p>
                    <p>Статус: {ticket.Status}</p>
                    <p>Категорія: {ticket.Category}</p>
                    <p>Пріоритет: {ticket.Priority}</p>
                    <button type="button" onClick={() => startEditing(ticket)}>
                      Редагувати
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(ticket.Id)}
                      disabled={deletingId === ticket.Id}
                    >
                      {deletingId === ticket.Id
                        ? "Видалення..."
                        : "Видалити"}
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default App;
