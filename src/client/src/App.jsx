import { useEffect, useState } from "react";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

async function readResponseJson(response, fallbackMessage) {
  const text = await response.text();

  if (!text) {
    throw new Error(fallbackMessage);
  }

  try {
    return JSON.parse(text);
  } catch {
    throw new Error(fallbackMessage);
  }
}

function App() {
  const [serverStatus, setServerStatus] = useState("Перевірка...");
  const [tickets, setTickets] = useState([]);
  const [statuses, setStatuses] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("нова");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editStatus, setEditStatus] = useState("нова");
  const [isUpdating, setIsUpdating] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  async function loadTickets() {
    const response = await fetch(`${apiUrl}/api/tickets`);
    const fallbackMessage = "Не вдалося завантажити заявки.";
    const body = await readResponseJson(response, fallbackMessage);

    if (!response.ok) {
      throw new Error(body.error ?? fallbackMessage);
    }

    setTickets(body);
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
    fetch(`${apiUrl}/api/ticket-statuses`)
      .then((response) => readResponseJson(
        response,
        "Не вдалося завантажити статуси заявок.",
      ))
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
  }

  async function handleUpdate(event) {
    event.preventDefault();
    setError("");
    setIsUpdating(true);

    try {
      const response = await fetch(`${apiUrl}/api/tickets/${editingId}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          Title: editTitle,
          Description: editDescription,
          Status: editStatus,
        }),
      });
      const body = await readResponseJson(
        response,
        "Не вдалося оновити заявку.",
      );

      if (!response.ok) {
        throw new Error(body.error ?? "Не вдалося оновити заявку.");
      }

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
      const response = await fetch(`${apiUrl}/api/tickets/${id}`, {
        method: "DELETE",
      });

      if (!response.ok) {
        const body = await readResponseJson(
          response,
          "Не вдалося видалити заявку.",
        );
        throw new Error(body.error ?? "Не вдалося видалити заявку.");
      }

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
      const response = await fetch(`${apiUrl}/api/tickets`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          Title: title,
          Description: description,
          Status: status,
        }),
      });
      const body = await readResponseJson(
        response,
        "Не вдалося створити заявку.",
      );

      if (!response.ok) {
        throw new Error(body.error ?? "Не вдалося створити заявку.");
      }

      await loadTickets();
      setTitle("");
      setDescription("");
      setStatus("нова");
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

          <button type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Збереження..." : "Створити заявку"}
          </button>
        </form>
        {error && <p role="alert">{error}</p>}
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
