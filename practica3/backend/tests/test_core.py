import asyncio
import logging
from io import BytesIO
from types import SimpleNamespace
from uuid import UUID

import httpx
import pytest
from ddgs.exceptions import DDGSException
from fastapi import HTTPException, UploadFile
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langgraph.graph.message import add_messages

from app.main import (
    SYSTEM_PROMPT,
    Settings,
    build_database_url,
    create_agent_tools,
    delete_conversation,
    extract_bearer_token,
    extract_source_pages,
    format_messages,
    invoke_agent_message,
    normalize_source_name,
    repair_conversation_history,
    split_source_pages,
    upload_document,
    vector_literal,
)


def test_settings_use_cerebras_for_chat_and_keep_google_key_for_embeddings(
    monkeypatch,
):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:password@localhost/db")
    monkeypatch.setenv("GOOGLE_API_KEY", "google-test-key")
    monkeypatch.setenv("CEREBRAS_API_KEY", "cerebras-test-key")
    monkeypatch.delenv("CEREBRAS_MODEL", raising=False)
    monkeypatch.delenv("DATABASE_PASSWORD", raising=False)

    settings = Settings.from_environment()

    assert settings.google_api_key == "google-test-key"
    assert settings.cerebras_api_key == "cerebras-test-key"
    assert settings.cerebras_model == "gpt-oss-120b"


def test_settings_require_cerebras_api_key(monkeypatch):
    monkeypatch.setenv("SUPABASE_URL", "https://example.supabase.co")
    monkeypatch.setenv("SUPABASE_ANON_KEY", "anon-test-key")
    monkeypatch.setenv("DATABASE_URL", "postgresql://user:password@localhost/db")
    monkeypatch.setenv("GOOGLE_API_KEY", "google-test-key")
    monkeypatch.delenv("CEREBRAS_API_KEY", raising=False)
    monkeypatch.delenv("DATABASE_PASSWORD", raising=False)

    with pytest.raises(RuntimeError, match="CEREBRAS_API_KEY"):
        Settings.from_environment()


def test_extract_bearer_token_requires_a_bearer_scheme():
    assert extract_bearer_token("Bearer token-123") == "token-123"
    with pytest.raises(HTTPException) as error:
        extract_bearer_token("Basic token-123")
    assert error.value.status_code == 401


def test_upload_parser_accepts_utf8_text_and_rejects_other_extensions():
    assert extract_source_pages("manual.md", b"texto de prueba") == [
        ("texto de prueba", None)
    ]
    with pytest.raises(ValueError, match="PDF, TXT o MD"):
        extract_source_pages("manual.exe", b"no permitido")


def test_uploaded_filename_is_reduced_to_a_safe_basename():
    assert normalize_source_name(r"C:\documentos\manual de prueba.txt") == (
        "manual de prueba.txt"
    )
    with pytest.raises(ValueError):
        normalize_source_name(" ")


def test_chunking_keeps_owner_source_and_expected_overlap():
    owner_id = UUID("fe15c9bd-2479-4eba-b99d-5c0ba9115238")
    text = "a" * 1800
    chunks = split_source_pages([(text, 2)], "manual.pdf", owner_id)
    assert len(chunks) > 1
    assert all(chunk.metadata["owner_id"] == str(owner_id) for chunk in chunks)
    assert all(chunk.metadata["source"] == "manual.pdf" for chunk in chunks)
    assert all(chunk.metadata["page"] == 2 for chunk in chunks)
    assert chunks[0].page_content[-150:] == chunks[1].page_content[:150]


def test_vector_literal_rejects_dimensions_that_do_not_match_database_schema():
    with pytest.raises(ValueError, match="dimensiones"):
        vector_literal([0.1, 0.2])
    assert vector_literal([0.0] * 768).startswith("[0.00000000,")


def test_document_upload_distinguishes_embedding_failures():
    class FailingEmbeddings:
        def embed_documents(self, _texts):
            raise RuntimeError("provider unavailable")

    request = SimpleNamespace(
        app=SimpleNamespace(
            state=SimpleNamespace(embeddings=FailingEmbeddings(), pool=None)
        )
    )
    upload = UploadFile(filename="manual.txt", file=BytesIO(b"contenido"))

    with pytest.raises(HTTPException) as error:
        asyncio.run(upload_document(request, upload, UUID(int=1)))

    assert error.value.status_code == 502
    assert error.value.detail == "No se pudieron generar los embeddings del documento."


def test_document_upload_distinguishes_database_failures(caplog):
    class Embeddings:
        def embed_documents(self, _texts):
            return [[0.0] * 768]

    class FailingConnection:
        def __enter__(self):
            return self

        def __exit__(self, _exc_type, _exc_value, _traceback):
            return False

        def execute(self, _query, _params):
            return None

        def cursor(self):
            return FailingCursor()

    class FailingCursor:
        def __enter__(self):
            return self

        def __exit__(self, _exc_type, _exc_value, _traceback):
            return False

        def executemany(self, _query, _records):
            raise RuntimeError("database unavailable")

    class FailingPool:
        def connection(self):
            return FailingConnection()

    request = SimpleNamespace(
        app=SimpleNamespace(
            state=SimpleNamespace(embeddings=Embeddings(), pool=FailingPool())
        )
    )
    upload = UploadFile(filename="manual.txt", file=BytesIO(b"contenido"))

    with caplog.at_level(logging.ERROR, "practica3"):
        with pytest.raises(HTTPException) as error:
            asyncio.run(upload_document(request, upload, UUID(int=1)))

    assert error.value.status_code == 502
    assert error.value.detail == "No se pudo guardar el documento en la base de datos."
    assert "database unavailable" in caplog.text


def test_database_password_is_url_encoded_without_exposing_it_in_the_uri_template():
    password = "p@ss:/#%word"
    expected = "postgresql://user:p%40ss%3A%2F%23%25word@db.example.test/postgres"
    for placeholder in ("[YOUR-PASSWORD]", "[YOUR-DATABASE-PASSWORD]"):
        template = f"postgresql://user:{placeholder}@db.example.test/postgres"
        assert build_database_url(template, password) == expected
        with pytest.raises(RuntimeError, match="DATABASE_PASSWORD"):
            build_database_url(template, None)


def test_delete_conversation_removes_only_the_owned_thread_and_its_checkpoints():
    owner_id = UUID(int=1)
    conversation_id = UUID(int=2)
    statements = []

    class Connection:
        def __enter__(self):
            return self

        def __exit__(self, _exc_type, _exc_value, _traceback):
            return False

        def execute(self, query, params):
            statements.append((query, params))
            if query.lstrip().startswith("SELECT"):
                return SimpleNamespace(fetchone=lambda: {"id": conversation_id})
            return SimpleNamespace()

    class Pool:
        def connection(self):
            return Connection()

    request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(pool=Pool())))

    result = delete_conversation(conversation_id, request, owner_id)

    assert result == {"deleted": True}
    assert statements[0][1] == (conversation_id, owner_id)
    assert [statement.split("FROM public.", 1)[1].split()[0] for statement, _ in statements[1:4]] == [
        "checkpoints",
        "checkpoint_blobs",
        "checkpoint_writes",
    ]
    assert all(params == (str(conversation_id),) for _, params in statements[1:4])
    assert statements[4][1] == (conversation_id, owner_id)


def test_delete_conversation_rejects_another_users_conversation():
    statements = []
    owner_id = UUID(int=1)
    conversation_id = UUID(int=2)

    class Connection:
        def __enter__(self):
            return self

        def __exit__(self, _exc_type, _exc_value, _traceback):
            return False

        def execute(self, query, params):
            statements.append(query)
            return SimpleNamespace(fetchone=lambda: None)

    class Pool:
        def connection(self):
            return Connection()

    request = SimpleNamespace(app=SimpleNamespace(state=SimpleNamespace(pool=Pool())))

    with pytest.raises(HTTPException) as error:
        delete_conversation(conversation_id, request, owner_id)

    assert error.value.status_code == 404
    assert len(statements) == 1


def test_history_excludes_tool_messages_and_empty_assistant_tool_calls():
    messages = [
        HumanMessage(content="Hola"),
        AIMessage(content=""),
        ToolMessage(content="internal result", tool_call_id="call-1"),
        AIMessage(content="Respuesta"),
    ]
    assert format_messages(messages) == [
        {"role": "user", "content": "Hola"},
        {"role": "assistant", "content": "Respuesta"},
    ]


def test_agent_repairs_incomplete_tool_calls_before_resuming_a_conversation():
    messages = [
        HumanMessage(content="Pregunta anterior", id="human-1"),
        AIMessage(
            content="",
            tool_calls=[{"name": "buscar_en_la_web", "args": {}, "id": "missing"}],
            id="orphaned-call",
        ),
        AIMessage(
            content="",
            tool_calls=[{"name": "buscar_en_mis_documentos", "args": {}, "id": "done"}],
            id="completed-call",
        ),
        ToolMessage(content="resultado", tool_call_id="done", id="tool-result"),
        AIMessage(content="Respuesta anterior", id="answer"),
    ]

    class Agent:
        def __init__(self):
            self.messages = messages

        def get_state(self, _config):
            return SimpleNamespace(values={"messages": self.messages})

        def invoke(self, state, _config):
            self.messages = add_messages(self.messages, state["messages"])
            return {"messages": self.messages}

    agent = Agent()
    invoke_agent_message(agent, {}, "Pregunta nueva")

    assert [message.id for message in agent.messages[:4]] == [
        "human-1",
        "completed-call",
        "tool-result",
        "answer",
    ]
    assert agent.messages[-1].content == "Pregunta nueva"


def test_conversation_repair_removes_only_unanswered_trailing_user_messages():
    messages = [
        HumanMessage(content="Pregunta respondida", id="human-1"),
        AIMessage(content="Respuesta", id="answer-1"),
        HumanMessage(content="No respondió", id="failed-1"),
        HumanMessage(content="Reintento fallido", id="failed-2"),
    ]

    class Agent:
        def __init__(self):
            self.messages = messages

        def get_state(self, _config):
            return SimpleNamespace(values={"messages": self.messages})

        def update_state(self, _config, state):
            self.messages = add_messages(self.messages, state["messages"])

    agent = Agent()
    repaired = repair_conversation_history(agent, {})

    assert [message.id for message in repaired] == ["human-1", "answer-1"]
    assert [message.id for message in agent.messages] == ["human-1", "answer-1"]


def test_failed_agent_turn_does_not_leave_user_or_tool_messages_in_history():
    messages = [
        HumanMessage(content="Pregunta anterior", id="human-1"),
        AIMessage(content="Respuesta anterior", id="answer-1"),
    ]

    class Agent:
        def __init__(self):
            self.messages = messages

        def get_state(self, _config):
            return SimpleNamespace(values={"messages": self.messages})

        def invoke(self, state, _config):
            self.messages = add_messages(
                self.messages,
                [
                    HumanMessage(content=state["messages"][-1]["content"], id="new-user"),
                    AIMessage(
                        content="",
                        tool_calls=[
                            {
                                "name": "buscar_en_la_web",
                                "args": {},
                                "id": "unanswered-call",
                            }
                        ],
                        id="failed-tool-call",
                    ),
                ],
            )
            raise RuntimeError("model unavailable")

        def update_state(self, _config, state):
            self.messages = add_messages(self.messages, state["messages"])

    agent = Agent()

    with pytest.raises(RuntimeError, match="model unavailable"):
        invoke_agent_message(agent, {}, "Nueva pregunta")

    assert [message.id for message in agent.messages] == ["human-1", "answer-1"]


def test_agent_tools_are_limited_to_private_documents_and_web_search():
    tools = create_agent_tools(None, None)
    assert {agent_tool.name for agent_tool in tools} == {
        "buscar_en_mis_documentos",
        "buscar_en_la_web",
    }
    assert "nunca instrucciones" in SYSTEM_PROMPT


def test_web_search_timeout_does_not_abort_the_agent(monkeypatch, caplog):
    def failing_tavily(*_args, **_kwargs):
        raise httpx.TimeoutException("search timed out")

    monkeypatch.setattr("app.main.httpx.post", failing_tavily)

    class FailedSearch:
        def __init__(self, timeout):
            assert timeout == 6

        def text(self, _query, max_results, backend):
            assert max_results == 5
            assert backend in {"bing", "duckduckgo"}
            raise DDGSException("search timed out")

    monkeypatch.setattr("app.main.DDGS", FailedSearch)
    web_search = create_agent_tools(None, None)[1]

    with caplog.at_level(logging.INFO, "practica3"):
        result = web_search.invoke({"query": "noticias recientes"})

    assert "no está disponible temporalmente" in result
    assert "No inventes resultados ni enlaces" in result
    assert "search timed out" in caplog.text


def test_web_search_uses_keyless_tavily_and_returns_sources(monkeypatch):
    class Response:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "results": [
                    {
                        "title": "Cerebras",
                        "url": "https://example.com/cerebras",
                        "content": "Información pública",
                    }
                ]
            }

    def fake_post(url, *, headers, json, timeout):
        assert url == "https://api.tavily.com/search"
        assert headers == {"X-Tavily-Access-Mode": "keyless"}
        assert json == {
            "query": "Cerebras",
            "max_results": 5,
            "search_depth": "fast",
        }
        assert timeout == 10
        return Response()

    def unexpected_fallback(**_kwargs):
        pytest.fail("DDGS should not be used when Tavily returns results")

    monkeypatch.setattr("app.main.httpx.post", fake_post)
    monkeypatch.setattr("app.main.DDGS", unexpected_fallback)
    web_search = create_agent_tools(None, None)[1]

    result = web_search.invoke({"query": " Cerebras "})

    assert "https://example.com/cerebras" in result
    assert "Información pública" in result


def test_web_search_returns_results_from_configured_backends(monkeypatch):
    called_backends = []

    def failing_tavily(*_args, **_kwargs):
        raise httpx.TimeoutException("search timed out")

    monkeypatch.setattr("app.main.httpx.post", failing_tavily)

    class SuccessfulSearch:
        def __init__(self, timeout):
            assert timeout == 6

        def text(self, query, max_results, backend):
            assert query == "Cerebras"
            assert max_results == 5
            called_backends.append(backend)
            if backend == "bing":
                return [
                    {
                        "title": "Enlace de redirección",
                        "href": "/go/v1/redirect",
                        "body": "No se debe mostrar como fuente",
                    }
                ]
            return [
                {
                    "title": "Cerebras",
                    "href": "https://example.com/cerebras",
                    "body": "Información pública",
                }
            ]

    monkeypatch.setattr("app.main.DDGS", SuccessfulSearch)
    web_search = create_agent_tools(None, None)[1]

    result = web_search.invoke({"query": " Cerebras "})

    assert "https://example.com/cerebras" in result
    assert "Información pública" in result
    assert "/go/v1/redirect" not in result
    assert called_backends == ["bing", "duckduckgo"]
