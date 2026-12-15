import { useEffect, useState } from "react";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3001";
const statuses = ["нова", "в роботі", "вирішена"];

function App() {
  const [serverStatus, setServerStatus] = useState("Перевірка...");
  const [tickets, setTickets] = useState([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [status, setStatus] = useState("нова");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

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
    fetch(`${apiUrl}/api/tickets`)
      .then((response) => {
        if (!response.ok) {
          throw new Error("Не вдалося завантажити заявки.");
        }
        return response.json();
      })
      .then(setTickets)
      .catch((fetchError) => setError(fetchError.message));
  }, []);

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
      const body = await response.json();

      if (!response.ok) {
        throw new Error(body.error ?? "Не вдалося створити заявку.");
      }

      setTickets((currentTickets) => [body, ...currentTickets]);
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
                <h3>{ticket.Title}</h3>
                <p>{ticket.Description || "Опис відсутній."}</p>
                <p>Статус: {ticket.Status}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}

export default App;
