import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";

type User = { id: string; username: string };
type Message = { role: "user" | "assistant"; content: string; created_at?: string };
type ChatSession = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  messages?: Message[];
};
type KnowledgeResult = {
  filename: string;
  chunk: number;
  content: string;
};
type AuthResponse = { access_token: string; user: User };

const API_URL = import.meta.env.VITE_API_URL ?? "http://127.0.0.1:7782";
const TOKEN_KEY = "practice2_access_token";

async function api<T>(
  path: string,
  token: string,
  init: RequestInit = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${API_URL}/api/v1${path}`, {
    ...init,
    headers,
  });
  if (!response.ok) {
    let message = `Error HTTP ${response.status}`;
    try {
      const body = await response.json();
      message = body.detail ?? message;
    } catch {
      // Keep the HTTP status when the server does not return JSON.
    }
    throw new Error(message);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export default function App() {
  const [token, setToken] = useState(() => localStorage.getItem(TOKEN_KEY) ?? "");
  const [user, setUser] = useState<User | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSession | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [knowledgeQuery, setKnowledgeQuery] = useState("");
  const [knowledgeResults, setKnowledgeResults] = useState<KnowledgeResult[]>(
    [],
  );
  const [knowledgeCount, setKnowledgeCount] = useState<number | null>(null);
  const [uploadMessage, setUploadMessage] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [mobileSidebar, setMobileSidebar] = useState(false);

  const refreshSessions = useCallback(async () => {
    if (!token) return;
    const result = await api<ChatSession[]>("/sessions", token);
    setSessions(result);
  }, [token]);

  const refreshKnowledgeCount = useCallback(async () => {
    if (!token) return;
    const result = await api<{ chunks: number }>("/knowledge/stats", token);
    setKnowledgeCount(result.chunks);
  }, [token]);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setSessions([]);
      setActiveSession(null);
      setMessages([]);
      return;
    }
    let cancelled = false;
    api<User>("/auth/me", token)
      .then(async (profile) => {
        if (cancelled) return;
        setUser(profile);
        const [sessionRows, stats] = await Promise.all([
          api<ChatSession[]>("/sessions", token),
          api<{ chunks: number }>("/knowledge/stats", token),
        ]);
        if (!cancelled) {
          setSessions(sessionRows);
          setKnowledgeCount(stats.chunks);
        }
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setToken("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function submitAuth(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const path = authMode === "register" ? "/auth/register" : "/auth/login";
      const response = await api<AuthResponse>(path, "", {
        method: "POST",
        body: JSON.stringify({ username, password }),
      });
      localStorage.setItem(TOKEN_KEY, response.access_token);
      setUser(response.user);
      setToken(response.access_token);
      setPassword("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  }

  async function newConversation() {
    if (!token) return;
    setError("");
    try {
      const session = await api<ChatSession>("/sessions", token, {
        method: "POST",
      });
      setSessions((previous) => [session, ...previous]);
      setActiveSession(session);
      setMessages([]);
      setMobileSidebar(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo crear la sesión.");
    }
  }

  async function openConversation(session: ChatSession) {
    if (!token) return;
    setError("");
    try {
      const detail = await api<ChatSession>(`/sessions/${session.id}`, token);
      setActiveSession(detail);
      setMessages(detail.messages ?? []);
      setMobileSidebar(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo abrir la sesión.");
    }
  }

  async function renameConversation(session: ChatSession) {
    const title = window.prompt("Nuevo nombre para la conversación:", session.title);
    if (title === null || !title.trim() || !token) return;
    setError("");
    try {
      const updated = await api<ChatSession>(`/sessions/${session.id}`, token, {
        method: "PATCH",
        body: JSON.stringify({ title: title.trim() }),
      });
      setSessions((previous) =>
        previous.map((item) => (item.id === session.id ? updated : item)),
      );
      if (activeSession?.id === session.id) setActiveSession(updated);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo renombrar.");
    }
  }

  async function removeConversation(session: ChatSession) {
    if (
      !token ||
      !window.confirm(`¿Eliminar la conversación «${session.title}»?`)
    )
      return;
    setError("");
    try {
      await api<void>(`/sessions/${session.id}`, token, { method: "DELETE" });
      setSessions((previous) => previous.filter((item) => item.id !== session.id));
      if (activeSession?.id === session.id) {
        setActiveSession(null);
        setMessages([]);
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo eliminar.");
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = prompt.trim();
    if (!message || !token || !activeSession || busy) return;
    setPrompt("");
    setError("");
    setBusy(true);
    setMessages((previous) => [...previous, { role: "user", content: message }]);
    try {
      const result = await api<{ content: string }>(
        `/sessions/${activeSession.id}/runs`,
        token,
        { method: "POST", body: JSON.stringify({ message }) },
      );
      setMessages((previous) => [
        ...previous,
        { role: "assistant", content: result.content },
      ]);
      await refreshSessions();
      setActiveSession((previous) =>
        previous?.title === "Nueva conversación"
          ? { ...previous, title: message.slice(0, 60) }
          : previous,
      );
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "El agente no pudo responder.");
    } finally {
      setBusy(false);
    }
  }

  async function uploadDocument(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !token) return;
    setUploadMessage("");
    setError("");
    setBusy(true);
    try {
      const data = new FormData();
      data.append("file", file);
      const result = await api<{ filename: string; chunks: number }>(
        "/knowledge/documents",
        token,
        { method: "POST", body: data },
      );
      setUploadMessage(
        `${result.filename}: indexado en ${result.chunks} fragmento(s) de Qdrant.`,
      );
      await refreshKnowledgeCount();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "No se pudo indexar el archivo.");
    } finally {
      setBusy(false);
    }
  }

  async function searchKnowledge(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!knowledgeQuery.trim() || !token) return;
    setError("");
    try {
      const result = await api<{ results: KnowledgeResult[] }>(
        "/knowledge/search",
        token,
        {
          method: "POST",
          body: JSON.stringify({ query: knowledgeQuery.trim() }),
        },
      );
      setKnowledgeResults(result.results);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Falló la búsqueda vectorial.");
    }
  }

  function signOut() {
    localStorage.removeItem(TOKEN_KEY);
    setToken("");
    setUser(null);
  }

  if (!token || !user) {
    return (
      <main className="auth-page">
        <form className="auth-card" onSubmit={submitAuth}>
          <div className="brand-mark">LC</div>
          <p className="eyebrow">PRACTICA DE AGNO #2</p>
          <h1>La Cripta</h1>
          <p className="muted">
            Una interfaz propia para conversar con tu asistente.
          </p>
          <label>
            Nombre de usuario
            <input
              autoComplete="username"
              minLength={3}
              maxLength={32}
              required
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="tu.usuario"
            />
          </label>
          <label>
            Contraseña
            <input
              autoComplete={
                authMode === "register" ? "new-password" : "current-password"
              }
              minLength={authMode === "register" ? 10 : 1}
              required
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder={
                authMode === "register" ? "Mínimo 10 caracteres" : "Tu contraseña"
              }
            />
          </label>
          {error && <div className="error-banner">{error}</div>}
          <button className="primary-button wide" disabled={busy}>
            {busy
              ? "Un momento..."
              : authMode === "register"
                ? "Crear cuenta"
                : "Iniciar sesión"}
          </button>
          <button
            className="text-button"
            onClick={() => {
              setAuthMode(authMode === "login" ? "register" : "login");
              setError("");
            }}
            type="button"
          >
            {authMode === "login"
              ? "¿Primera vez? Crea tu cuenta"
              : "Ya tengo cuenta. Iniciar sesión"}
          </button>
          <span className="auth-note">
            Cuentas y conversaciones aisladas por usuario
          </span>
        </form>
      </main>
    );
  }

  return (
    <main className="workspace">
      {mobileSidebar && (
        <button
          className="mobile-backdrop"
          aria-label="Cerrar menú lateral"
          onClick={() => setMobileSidebar(false)}
        />
      )}
      <aside className={`sidebar ${mobileSidebar ? "sidebar-open" : ""}`}>
        <div className="side-top">
          <div className="brand-lockup">
            <span className="brand-mark small">LC</span>
            <span>
              <strong>La Cripta</strong>
              <small>PRACTICA 2 · AGENTOS</small>
            </span>
          </div>
          <button className="ghost-button" onClick={signOut}>
            Salir
          </button>
        </div>

        <button className="primary-button wide new-chat" onClick={newConversation}>
          <span>＋</span> Nueva conversación
        </button>

        <div className="side-section">
          <div className="section-title">
            <span>Conversaciones</span>
            <span className="count-pill">{sessions.length}</span>
          </div>
          <div className="session-list">
            {sessions.map((session) => (
              <div
                className={`session-row ${activeSession?.id === session.id ? "active" : ""}`}
                key={session.id}
              >
                <button
                  className="session-open"
                  onClick={() => void openConversation(session)}
                >
                  <span className="session-dot" />
                  <span className="session-name">{session.title}</span>
                </button>
                <button
                  className="session-action"
                  title="Renombrar"
                  onClick={() => void renameConversation(session)}
                >
                  ✎
                </button>
                <button
                  className="session-action danger"
                  title="Eliminar"
                  onClick={() => void removeConversation(session)}
                >
                  ×
                </button>
              </div>
            ))}
            {sessions.length === 0 && (
              <p className="empty-note">Tus chats guardados aparecerán aquí.</p>
            )}
          </div>
        </div>

        <div className="side-section knowledge-panel">
          <div className="section-title">
            <span>Base vectorial Qdrant</span>
            <span className="status-dot" title="Persistente" />
          </div>
          <p className="knowledge-caption">
            {knowledgeCount ?? 0} fragmentos · 1000 caracteres · 150 de solapamiento
          </p>
          <button
            className="secondary-button wide"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            ↑ &nbsp; Cargar PDF, TXT o MD
          </button>
          <input
            ref={fileInput}
            className="visually-hidden"
            type="file"
            accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
            onChange={(event) => void uploadDocument(event)}
          />
          {uploadMessage && <p className="success-note">{uploadMessage}</p>}
          <form className="search-form" onSubmit={searchKnowledge}>
            <input
              aria-label="Buscar en documentos"
              maxLength={300}
              placeholder="Buscar pasajes..."
              value={knowledgeQuery}
              onChange={(event) => setKnowledgeQuery(event.target.value)}
            />
            <button aria-label="Buscar" type="submit">
              ↗
            </button>
          </form>
          {knowledgeResults.length > 0 && (
            <div className="search-results">
              {knowledgeResults.map((item, index) => (
                <article className="search-result" key={`${item.filename}-${item.chunk}-${index}`}>
                  <strong>{item.filename} · fragmento {item.chunk}</strong>
                  <p>{item.content}</p>
                </article>
              ))}
            </div>
          )}
        </div>

        <div className="side-footer">
          <span className="status-dot" />
          <span>API REST AgentOS</span>
          <a href={`${API_URL}/docs`} target="_blank" rel="noreferrer">
            /docs ↗
          </a>
        </div>
      </aside>

      <section className="chat-panel">
        <header className="chat-header">
          <button
            aria-label="Abrir menú"
            className="mobile-menu"
            onClick={() => setMobileSidebar(true)}
          >
            ☰
          </button>
          <div>
            <p className="eyebrow">ASISTENTE · GEMINI</p>
            <h2>{activeSession?.title ?? "Tu espacio de conversación"}</h2>
          </div>
          <div className="user-badge">
            <span className="avatar">{user.username.slice(0, 1).toUpperCase()}</span>
            <span>{user.username}</span>
          </div>
        </header>

        <div className="conversation">
          {!activeSession ? (
            <div className="welcome-card">
              <span className="welcome-icon">✦</span>
              <p className="eyebrow">TU ASISTENTE, TUS CONVERSACIONES</p>
              <h1>¿Qué vamos a resolver hoy?</h1>
              <p>
                Conversa con AgentOS, consulta tus documentos o empieza un chat
                nuevo.
              </p>
              <button className="primary-button" onClick={newConversation}>
                Iniciar una conversación <span>→</span>
              </button>
            </div>
          ) : messages.length === 0 ? (
            <div className="conversation-empty">
              <span className="welcome-icon">✦</span>
              <h2>Hola, {user.username}</h2>
              <p>Escribe tu primera pregunta para iniciar esta sesión.</p>
            </div>
          ) : (
            <div className="message-list">
              {messages.map((message, index) => (
                <article
                  className={`message ${message.role}`}
                  key={`${message.role}-${index}`}
                >
                  <span className="message-avatar">
                    {message.role === "user" ? user.username.slice(0, 1).toUpperCase() : "✦"}
                  </span>
                  <div className="message-content">
                    <span className="message-author">
                      {message.role === "user" ? user.username : "La Cripta"}
                    </span>
                    <p>{message.content}</p>
                  </div>
                </article>
              ))}
              {busy && (
                <div className="thinking"><span /> El asistente está pensando…</div>
              )}
            </div>
          )}
        </div>

        <div className="composer-wrap">
          {error && <div className="error-banner inline-error">{error}</div>}
          <form className="composer" onSubmit={sendMessage}>
            <textarea
              aria-label="Escribe tu mensaje"
              disabled={!activeSession || busy}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
              placeholder={
                activeSession
                  ? "Escribe un mensaje… (Enter para enviar)"
                  : "Crea o selecciona una conversación para escribir"
              }
              rows={1}
              value={prompt}
            />
            <button
              aria-label="Enviar mensaje"
              className="send-button"
              disabled={!activeSession || !prompt.trim() || busy}
            >
              ↑
            </button>
          </form>
          <p className="composer-footnote">
            La Cripta usa AgentOS y puede cometer errores. Verifica la información importante.
          </p>
        </div>
      </section>
    </main>
  );
}
