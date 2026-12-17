import { useCallback, useEffect, useRef, useState } from "react";
import type { FormEvent, ChangeEvent } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Session, SupabaseClient } from "@supabase/supabase-js";

type Props = {
  supabase: SupabaseClient;
};

type Conversation = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};

type ApiError = {
  detail?: string;
};

function AuthPanel({ supabase }: Props) {
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice("");
    if (mode === "register" && password.length < 8) {
      setNotice("La contraseña debe tener al menos 8 caracteres.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "register") {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) throw error;
        if (!data.session) {
          setNotice("Cuenta creada. Revisa tu correo para confirmar el registro.");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password,
        });
        if (error) throw error;
      }
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "No se pudo completar el acceso.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-card">
        <div className="brand-mark">LC</div>
        <p className="eyebrow">PRÁCTICA 3 · LANGCHAIN + RAG</p>
        <h1>La Cripta</h1>
        <p className="muted">
          Pregunta a tus documentos, consulta la web y continúa tus conversaciones.
        </p>
        <div className="auth-tabs" role="tablist" aria-label="Acceso">
          <button
            className={mode === "login" ? "selected" : ""}
            onClick={() => {
              setMode("login");
              setNotice("");
            }}
            type="button"
          >
            Iniciar sesión
          </button>
          <button
            className={mode === "register" ? "selected" : ""}
            onClick={() => {
              setMode("register");
              setNotice("");
            }}
            type="button"
          >
            Crear cuenta
          </button>
        </div>
        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="email">Correo electrónico</label>
          <input
            autoComplete="email"
            id="email"
            onChange={(event) => setEmail(event.target.value)}
            required
            type="email"
            value={email}
          />
          <label htmlFor="password">Contraseña</label>
          <input
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            id="password"
            minLength={mode === "register" ? 8 : undefined}
            onChange={(event) => setPassword(event.target.value)}
            required
            type="password"
            value={password}
          />
          {notice && <p className="notice" role="alert">{notice}</p>}
          <button className="primary-button wide" disabled={busy} type="submit">
            {busy
              ? "Un momento…"
              : mode === "login"
                ? "Entrar"
                : "Crear mi cuenta"}
          </button>
        </form>
        <p className="auth-footnote">
          Tus conversaciones y documentos son privados para tu cuenta.
        </p>
      </section>
    </main>
  );
}

function App({ supabase }: Props) {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [notice, setNotice] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const activeIdRef = useRef<string | null>(null);
  const messageRequestRef = useRef(0);
  const authChangeRef = useRef(0);
  const userIdRef = useRef<string | null>(null);

  useEffect(() => {
    let active = true;
    const initialAuthChange = authChangeRef.current;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active || authChangeRef.current !== initialAuthChange) return;
      if (error) setNotice(error.message);
      userIdRef.current = data.session?.user.id ?? null;
      setSession(data.session);
      setAuthReady(true);
    });
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      authChangeRef.current += 1;
      const nextUserId = nextSession?.user.id ?? null;
      const userChanged = userIdRef.current !== nextUserId;
      userIdRef.current = nextUserId;
      setSession(nextSession);
      setAuthReady(true);
      if (!userChanged) return;
      messageRequestRef.current += 1;
      activeIdRef.current = null;
      setConversations([]);
      setActiveId(null);
      setMessages([]);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [supabase]);

  const apiRequest = useCallback(
    async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) throw new Error("Tu sesión expiró. Inicia sesión otra vez.");
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${token}`);
      if (init.body && !(init.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
      }
      const response = await fetch(`/api${path}`, { ...init, headers });
      const payload = (await response.json().catch(() => ({}))) as ApiError & T;
      if (!response.ok) {
        throw new Error(payload.detail || "La solicitud no se pudo completar.");
      }
      return payload;
    },
    [supabase],
  );

  const refreshConversations = useCallback(async () => {
    const response = await apiRequest<{ conversations: Conversation[] }>(
      "/conversations",
    );
    setConversations(response.conversations);
  }, [apiRequest]);

  useEffect(() => {
    if (!session) return;
    refreshConversations().catch((error: unknown) => {
      setNotice(error instanceof Error ? error.message : "No se cargó el historial.");
    });
  }, [session?.user.id, refreshConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, busy]);

  async function selectConversation(conversationId: string) {
    const requestId = ++messageRequestRef.current;
    setNotice("");
    activeIdRef.current = conversationId;
    setActiveId(conversationId);
    setMessages([]);
    try {
      const response = await apiRequest<{ messages: ChatMessage[] }>(
        `/conversations/${conversationId}/messages`,
      );
      if (
        requestId !== messageRequestRef.current ||
        activeIdRef.current !== conversationId
      ) {
        return;
      }
      setMessages(response.messages);
    } catch (error) {
      if (
        requestId !== messageRequestRef.current ||
        activeIdRef.current !== conversationId
      ) {
        return;
      }
      setNotice(error instanceof Error ? error.message : "No se cargó la conversación.");
    }
  }

  async function createConversation() {
    const requestId = ++messageRequestRef.current;
    setNotice("");
    try {
      const response = await apiRequest<{ conversation: Conversation }>(
        "/conversations",
        { method: "POST" },
      );
      setConversations((current) => [response.conversation, ...current]);
      if (requestId !== messageRequestRef.current) return;
      activeIdRef.current = response.conversation.id;
      setActiveId(response.conversation.id);
      setMessages([]);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se creó la conversación.");
    }
  }

  async function deleteConversation(conversation: Conversation) {
    if (deletingId) return;
    if (!window.confirm(`¿Eliminar “${conversation.title}”? Esta acción no se puede deshacer.`)) {
      return;
    }

    setNotice("");
    setDeletingId(conversation.id);
    try {
      await apiRequest<{ deleted: boolean }>(
        `/conversations/${conversation.id}`,
        { method: "DELETE" },
      );
      setConversations((current) =>
        current.filter((item) => item.id !== conversation.id),
      );
      if (activeIdRef.current === conversation.id) {
        messageRequestRef.current += 1;
        activeIdRef.current = null;
        setActiveId(null);
        setMessages([]);
      }
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "No se pudo eliminar la conversación.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    setNotice("");
    const requestId = ++messageRequestRef.current;
    let conversationId = activeId;
    if (!conversationId) {
      try {
        const response = await apiRequest<{ conversation: Conversation }>(
          "/conversations",
          { method: "POST" },
        );
        conversationId = response.conversation.id;
        if (requestId !== messageRequestRef.current) {
          setNotice("Se creó una conversación, pero el mensaje quedó sin enviar porque cambiaste de conversación.");
          return;
        }
        activeIdRef.current = conversationId;
        setActiveId(conversationId);
        setConversations((current) => [response.conversation, ...current]);
      } catch (error) {
        setNotice(error instanceof Error ? error.message : "No se pudo iniciar el chat.");
        return;
      }
    }
    setDraft("");
    setBusy(true);
    try {
      const response = await apiRequest<{
        answer: string;
        messages: ChatMessage[];
      }>(`/conversations/${conversationId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message: content }),
      });
      if (
        requestId === messageRequestRef.current &&
        activeIdRef.current === conversationId
      ) {
        setMessages(response.messages);
      }
      await refreshConversations();
    } catch (error) {
      if (
        requestId === messageRequestRef.current &&
        activeIdRef.current === conversationId
      ) {
        setDraft(content);
        setNotice(error instanceof Error ? error.message : "El agente no pudo responder.");
      }
    } finally {
      setBusy(false);
    }
  }

  async function uploadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setNotice("");
    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      const response = await apiRequest<{ source: string; chunks: number }>(
        "/documents",
        { method: "POST", body: form },
      );
      setNotice(
        `“${response.source}” se guardó en tu base privada (${response.chunks} fragmentos).`,
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo cargar el archivo.");
    } finally {
      setUploading(false);
    }
  }

  if (!authReady) return <main className="startup">Cargando tu sesión…</main>;
  if (!session) return <AuthPanel supabase={supabase} />;

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark small">LC</div>
          <div>
            <strong>La Cripta</strong>
            <span>Práctica 3 · IA</span>
          </div>
        </div>
        <button className="new-chat" onClick={createConversation} type="button">
          <span aria-hidden="true">＋</span> Nueva conversación
        </button>
        <div className="history-heading">HISTORIAL</div>
        <nav className="conversation-list" aria-label="Conversaciones anteriores">
          {conversations.map((conversation) => {
            const isActive = activeId === conversation.id;
            return (
              <div
                className={`conversation-item ${isActive ? "active" : ""}`}
                key={conversation.id}
              >
                <button
                  aria-current={isActive ? "page" : undefined}
                  className="conversation-link"
                  onClick={() => selectConversation(conversation.id)}
                  type="button"
                >
                  <span className="conversation-icon" aria-hidden="true">◷</span>
                  <span className="conversation-title">{conversation.title}</span>
                </button>
                <button
                  aria-label={`Eliminar conversación: ${conversation.title}`}
                  className="conversation-delete"
                  disabled={Boolean(deletingId) || (busy && isActive)}
                  onClick={() => void deleteConversation(conversation)}
                  title="Eliminar conversación"
                  type="button"
                >
                  ×
                </button>
              </div>
            );
          })}
          {conversations.length === 0 && (
            <p className="empty-history">Tus conversaciones aparecerán aquí.</p>
          )}
        </nav>
        <div className="account">
          <div className="account-avatar">
            {(session.user.email?.[0] || "U").toUpperCase()}
          </div>
          <div className="account-email">{session.user.email}</div>
          <button
            aria-label="Cerrar sesión"
            className="logout"
            onClick={() => void supabase.auth.signOut()}
            title="Cerrar sesión"
            type="button"
          >
            ↗
          </button>
        </div>
      </aside>

      <section className="chat-panel">
        <header className="topbar">
          <div>
            <span className="status-dot" />
            <span>Asistente de estudio</span>
          </div>
          <span className="model-badge">Cerebras · Gemini RAG</span>
        </header>

        <section className="conversation-body" aria-live="polite">
          {messages.length === 0 && (
            <div className="welcome">
              <div className="welcome-orb">✳</div>
              <p className="eyebrow">TU ASISTENTE ACADÉMICO</p>
              <h1>¿Qué quieres descubrir hoy?</h1>
              <p className="muted">
                Carga tus apuntes para preguntar sobre ellos o pide una búsqueda web.
              </p>
              <div className="suggestion-row">
                <button
                  onClick={() => setDraft("¿Qué información puedes encontrar en mis documentos?")}
                  type="button"
                >
                  <span>⌕</span> Explorar mis documentos
                </button>
                <button
                  onClick={() => setDraft("Busca en la web información actual sobre agentes de IA.")}
                  type="button"
                >
                  <span>↗</span> Buscar en la web
                </button>
              </div>
              <button
                className="upload-prompt"
                disabled={uploading}
                onClick={() => fileRef.current?.click()}
                type="button"
              >
                {uploading ? "Indexando documento…" : "＋ Cargar PDF, TXT o MD"}
              </button>
            </div>
          )}
          {messages.map((message, index) => (
            <article className={`message ${message.role}`} key={`${index}-${message.role}`}>
              <div className="message-avatar">
                {message.role === "assistant" ? "LC" : "TÚ"}
              </div>
              <div className="message-content">
                <span className="message-label">
                  {message.role === "assistant" ? "La Cripta" : "Tú"}
                </span>
                {message.role === "assistant" ? (
                  <div className="message-markdown">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        a: ({ children, href }) => (
                          <a href={href} rel="noreferrer" target="_blank">
                            {children}
                          </a>
                        ),
                        img: ({ alt }) => <span>{alt}</span>,
                      }}
                    >
                      {message.content}
                    </ReactMarkdown>
                  </div>
                ) : (
                  <p>{message.content}</p>
                )}
              </div>
            </article>
          ))}
          {busy && (
            <div className="message assistant">
              <div className="message-avatar">LC</div>
              <div className="message-content">
                <span className="message-label">La Cripta</span>
                <p className="thinking"><span /> <span /> <span /></p>
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </section>

        <footer className="composer-wrap">
          {notice && (
            <div className="notice app-notice" role="status">
              {notice}
              <button aria-label="Cerrar aviso" onClick={() => setNotice("")} type="button">
                ×
              </button>
            </div>
          )}
          <form className="composer" onSubmit={sendMessage}>
            <button
              aria-label="Cargar documento PDF, TXT o MD"
              className="attach-button"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
              title="Cargar documento"
              type="button"
            >
              {uploading ? "…" : "＋"}
            </button>
            <input
              aria-label="Escribe tu mensaje"
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Pregunta sobre tus documentos o escribe una consulta…"
              value={draft}
            />
            <button
              aria-label="Enviar mensaje"
              className="send-button"
              disabled={busy || !draft.trim()}
              type="submit"
            >
              ↑
            </button>
          </form>
          <p className="composer-note">
            Las respuestas pueden contener errores. Verifica las fuentes importantes.
          </p>
        </footer>
        <input
          accept=".pdf,.txt,.md,application/pdf,text/plain,text/markdown"
          className="visually-hidden"
          onChange={uploadFile}
          ref={fileRef}
          type="file"
        />
      </section>
    </main>
  );
}

export default App;
