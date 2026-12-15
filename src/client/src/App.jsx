import { useEffect, useState } from "react";

const apiUrl = import.meta.env.VITE_API_URL ?? "http://localhost:3001";

function App() {
  const [serverStatus, setServerStatus] = useState("Перевірка...");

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

  return (
    <main>
      <h1>TicketFlow</h1>
      <p>Базовий каркас застосунку служби підтримки.</p>
      <p>Статус сервера: {serverStatus}</p>
    </main>
  );
}

export default App;
