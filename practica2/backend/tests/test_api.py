import asyncio
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import app.api as practice_api
from app.database import initialize_database
from app.main import app as application, agent, retrieve_user_knowledge, vector_db


@pytest.fixture
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    database_path = tmp_path / "practice2.sqlite3"
    monkeypatch.setattr("app.database.APP_DB_PATH", database_path)
    monkeypatch.setenv("PRACTICA2_JWT_SECRET", "test-signing-key-with-at-least-thirty-two-characters")
    initialize_database()
    with TestClient(application) as test_client:
        yield test_client


def register(client: TestClient, username: str) -> dict[str, str]:
    response = client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": "un-password-largo-y-seguro"},
    )
    assert response.status_code == 201
    return response.json()


def test_registration_and_session_lifecycle_are_scoped_to_the_owner(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    first_user = register(client, "usuario_uno")
    second_user = register(client, "usuario_dos")
    first_headers = {"Authorization": f"Bearer {first_user['access_token']}"}
    second_headers = {"Authorization": f"Bearer {second_user['access_token']}"}

    async def no_op_sync(*args, **kwargs):
        return None

    monkeypatch.setattr(practice_api, "_sync_agentos_session", no_op_sync)

    created = client.post("/api/v1/sessions", headers=first_headers)
    assert created.status_code == 201
    session_id = created.json()["id"]

    assert client.get(f"/api/v1/sessions/{session_id}", headers=second_headers).status_code == 404
    renamed = client.patch(
        f"/api/v1/sessions/{session_id}",
        headers=first_headers,
        json={"title": "Conversación de prueba"},
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Conversación de prueba"

    deleted = client.delete(f"/api/v1/sessions/{session_id}", headers=first_headers)
    assert deleted.status_code == 204
    assert client.get(f"/api/v1/sessions/{session_id}", headers=first_headers).status_code == 404


def test_protected_routes_require_login(client: TestClient):
    assert client.get("/api/v1/sessions").status_code == 401


def test_agentos_and_practice_routes_are_documented(client: TestClient):
    response = client.get("/openapi.json")

    assert response.status_code == 200
    paths = response.json()["paths"]
    assert "/agents/{agent_id}/runs" in paths
    assert "/api/v1/auth/register" in paths
    assert "/api/v1/sessions/{session_id}" in paths
    assert "/api/v1/knowledge/documents" in paths


def test_agent_requires_real_web_search_for_current_facts():
    instructions = " ".join(agent.instructions or [])
    duckduckgo = next(tool for tool in agent.tools if type(tool).__name__ == "DuckDuckGoTools")

    assert "debes llamar a DuckDuckGoTools.web_search" in instructions
    assert "enlaces directos devueltos por la herramienta" in instructions
    assert "web_search" in duckduckgo.functions


def test_authenticated_vector_stats_start_empty(client: TestClient):
    account = register(client, "vector_owner")
    response = client.get(
        "/api/v1/knowledge/stats",
        headers={"Authorization": f"Bearer {account['access_token']}"},
    )

    assert response.status_code == 200
    assert response.json() == {"database": "Qdrant (persistente en disco)", "chunks": 0}


def test_run_uses_agentos_and_persists_chat_history(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
):
    account = register(client, "chat_owner")
    headers = {"Authorization": f"Bearer {account['access_token']}"}
    session = client.post("/api/v1/sessions", headers=headers).json()
    observed: dict[str, str] = {}

    async def fake_agentos_run(base_url, agent_id, user_id, session_id, message):
        observed.update(
            base_url=base_url,
            agent_id=agent_id,
            user_id=user_id,
            session_id=session_id,
            message=message,
        )
        return {"run_id": "test-run", "content": "La respuesta del agente es correcta."}

    monkeypatch.setattr(practice_api, "run_agentos", fake_agentos_run)
    response = client.post(
        f"/api/v1/sessions/{session['id']}/runs",
        headers=headers,
        json={"message": "Hola, agente."},
    )

    assert response.status_code == 200
    assert response.json()["content"] == "La respuesta del agente es correcta."
    assert observed == {
        "base_url": "http://127.0.0.1:7782",
        "agent_id": "la-cripta-practica-2",
        "user_id": account["user"]["id"],
        "session_id": session["id"],
        "message": "Hola, agente.",
    }

    history = client.get(f"/api/v1/sessions/{session['id']}", headers=headers).json()
    assert [message["role"] for message in history["messages"]] == ["user", "assistant"]
    assert history["messages"][1]["content"] == "La respuesta del agente es correcta."


def test_agent_knowledge_retriever_uses_shared_sync_qdrant_client(
    monkeypatch: pytest.MonkeyPatch,
):
    observed: list[dict] = []

    def search(**kwargs):
        observed.append(kwargs)
        return [SimpleNamespace(to_dict=lambda: {"content": "NUBE-7351"})]

    def reject_async_search(*args, **kwargs):
        raise AssertionError("El retriever no debe abrir un cliente Qdrant asíncrono.")

    monkeypatch.setattr(vector_db, "search", search)
    monkeypatch.setattr(vector_db, "async_search", reject_async_search)

    assert asyncio.run(
        retrieve_user_knowledge(
            query="código de verificación",
            num_documents=3,
            filters={"source_filename": "manual.txt"},
            user_id="owner-123",
        )
    ) == [{"content": "NUBE-7351"}]
    assert observed == [
        {
            "query": "código de verificación",
            "limit": 3,
            "filters": {"source_filename": "manual.txt"},
            "user_id": "owner-123",
        }
    ]
    assert asyncio.run(retrieve_user_knowledge(query="consulta", user_id=None)) == []
    assert len(observed) == 1
