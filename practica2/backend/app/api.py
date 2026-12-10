import hashlib
import logging
import os
import re
import sqlite3
from typing import Any
from uuid import uuid4

import httpx
from agno.vectordb.qdrant import Qdrant
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, Field
from qdrant_client.http import models as qdrant_models

from app.database import connection, utc_now
from app.documents import (
    CHUNK_OVERLAP,
    CHUNK_SIZE,
    MAX_FILE_BYTES,
    chunk_document,
    extract_text,
)
from app.security import create_access_token, get_current_user, hash_password, verify_password

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1")
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,32}$")
AGENT_ID = "la-cripta-practica-2"
_vector_db: Qdrant | None = None


def configure_vector_db(instance: Qdrant) -> None:
    global _vector_db
    _vector_db = instance


def get_vector_db() -> Qdrant:
    if _vector_db is None:
        raise RuntimeError("La base vectorial de Qdrant no está configurada.")
    return _vector_db


class Credentials(BaseModel):
    username: str = Field(min_length=3, max_length=32)
    password: str = Field(min_length=10, max_length=128)


class SessionTitle(BaseModel):
    title: str = Field(min_length=1, max_length=80)


class RunRequest(BaseModel):
    message: str = Field(min_length=1, max_length=8000)


class SearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=300)


def _session_for_user(session_id: str, user_id: str) -> dict[str, Any]:
    with connection() as db:
        row = db.execute(
            "SELECT id, title, created_at, updated_at FROM sessions "
            "WHERE id = ? AND user_id = ?",
            (session_id, user_id),
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=404, detail="No se encontró esa conversación.")
    return dict(row)


def _serialize_session(row: Any) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


@router.get("/health", tags=["Practice 2"])
def health() -> dict[str, str]:
    return {"status": "ok"}


@router.post("/auth/register", status_code=201, tags=["Authentication"])
def register(credentials: Credentials) -> dict[str, Any]:
    username = credentials.username.strip()
    if not USERNAME_RE.fullmatch(username):
        raise HTTPException(
            status_code=422,
            detail="El usuario debe tener 3-32 caracteres: letras, números, punto, guion o guion bajo.",
        )
    if len(credentials.password) < 10:
        raise HTTPException(status_code=422, detail="La contraseña debe tener al menos 10 caracteres.")
    user_id = str(uuid4())
    with connection() as db:
        try:
            db.execute(
                "INSERT INTO users (id, username, password_hash, created_at) VALUES (?, ?, ?, ?)",
                (user_id, username, hash_password(credentials.password), utc_now()),
            )
        except sqlite3.IntegrityError as error:
            raise HTTPException(status_code=409, detail="Ese nombre de usuario ya está registrado.") from error
    user = {"id": user_id, "username": username}
    return {
        "access_token": create_access_token(user_id),
        "token_type": "bearer",
        "user": user,
    }


@router.post("/auth/login", tags=["Authentication"])
def login(credentials: Credentials) -> dict[str, Any]:
    with connection() as db:
        row = db.execute(
            "SELECT id, username, password_hash FROM users WHERE username = ? COLLATE NOCASE",
            (credentials.username.strip(),),
        ).fetchone()
    if row is None or not verify_password(credentials.password, row["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Usuario o contraseña incorrectos.",
            headers={"WWW-Authenticate": "Bearer"},
        )
    user = {"id": row["id"], "username": row["username"]}
    return {
        "access_token": create_access_token(user["id"]),
        "token_type": "bearer",
        "user": user,
    }


@router.get("/auth/me", tags=["Authentication"])
def current_user(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, str]:
    return {"id": user["id"], "username": user["username"]}


@router.get("/sessions", tags=["Sessions"])
def list_sessions(user: dict[str, Any] = Depends(get_current_user)) -> list[dict[str, Any]]:
    with connection() as db:
        rows = db.execute(
            "SELECT id, title, created_at, updated_at FROM sessions "
            "WHERE user_id = ? ORDER BY updated_at DESC",
            (user["id"],),
        ).fetchall()
    return [_serialize_session(row) for row in rows]


@router.post("/sessions", status_code=201, tags=["Sessions"])
def create_session(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, Any]:
    session_id = str(uuid4())
    now = utc_now()
    with connection() as db:
        db.execute(
            "INSERT INTO sessions (id, user_id, title, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
            (session_id, user["id"], "Nueva conversación", now, now),
        )
        row = db.execute(
            "SELECT id, title, created_at, updated_at FROM sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
    return _serialize_session(row)


@router.get("/sessions/{session_id}", tags=["Sessions"])
def get_session(
    session_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    session = _session_for_user(session_id, user["id"])
    with connection() as db:
        rows = db.execute(
            "SELECT role, content, created_at FROM messages "
            "WHERE session_id = ? AND user_id = ? ORDER BY id",
            (session_id, user["id"]),
        ).fetchall()
    session["messages"] = [dict(row) for row in rows]
    return session


@router.patch("/sessions/{session_id}", tags=["Sessions"])
async def rename_session(
    session_id: str,
    request: SessionTitle,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    _session_for_user(session_id, user["id"])
    title = request.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="Escribe un nombre para la conversación.")
    await _sync_agentos_session(session_id, user["id"], title=title)
    with connection() as db:
        db.execute(
            "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?",
            (title, utc_now(), session_id, user["id"]),
        )
        row = db.execute(
            "SELECT id, title, created_at, updated_at FROM sessions WHERE id = ?",
            (session_id,),
        ).fetchone()
    return _serialize_session(row)


@router.delete("/sessions/{session_id}", status_code=204, tags=["Sessions"])
async def delete_session(
    session_id: str,
    user: dict[str, Any] = Depends(get_current_user),
) -> None:
    _session_for_user(session_id, user["id"])
    await _sync_agentos_session(session_id, user["id"])
    with connection() as db:
        db.execute("DELETE FROM sessions WHERE id = ? AND user_id = ?", (session_id, user["id"]))


async def _sync_agentos_session(
    session_id: str,
    user_id: str,
    title: str | None = None,
) -> None:
    base_url = os.getenv("AGENTOS_INTERNAL_URL", "http://127.0.0.1:7782").rstrip("/")
    try:
        async with httpx.AsyncClient(base_url=base_url, timeout=15) as client:
            if title is None:
                response = await client.delete(
                    f"/sessions/{session_id}",
                    params={"user_id": user_id},
                )
            else:
                response = await client.post(
                    f"/sessions/{session_id}/rename",
                    params={"user_id": user_id, "type": "agent"},
                    json={"session_name": title},
                )
    except httpx.HTTPError as error:
        logger.exception("Could not synchronize session changes with AgentOS")
        raise HTTPException(
            status_code=502,
            detail="No se pudo sincronizar el cambio de sesión con AgentOS.",
        ) from error
    if response.status_code == 404:
        return
    if response.is_error:
        logger.error(
            "AgentOS rejected session synchronization with HTTP %s",
            response.status_code,
        )
        raise HTTPException(
            status_code=502,
            detail="AgentOS no pudo actualizar la sesión.",
        )


async def run_agentos(
    base_url: str,
    agent_id: str,
    user_id: str,
    session_id: str,
    message: str,
) -> dict[str, Any]:
    async with httpx.AsyncClient(base_url=base_url.rstrip("/"), timeout=210) as client:
        response = await client.post(
            f"/agents/{agent_id}/runs",
            data={
                "message": message,
                "user_id": user_id,
                "session_id": session_id,
                "stream": "false",
            },
        )
    if response.is_error:
        detail = response.text[:300] or response.reason_phrase
        raise HTTPException(status_code=502, detail=f"AgentOS respondió HTTP {response.status_code}: {detail}")
    try:
        result = response.json()
    except ValueError as error:
        raise HTTPException(status_code=502, detail="AgentOS devolvió una respuesta no válida.") from error
    return result


@router.post("/sessions/{session_id}/runs", tags=["AgentOS runs"])
async def create_run(
    session_id: str,
    request: RunRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    session = _session_for_user(session_id, user["id"])
    message = request.message.strip()
    if not message:
        raise HTTPException(status_code=422, detail="Escribe un mensaje.")
    now = utc_now()
    with connection() as db:
        db.execute(
            "INSERT INTO messages (session_id, user_id, role, content, created_at) "
            "VALUES (?, ?, 'user', ?, ?)",
            (session_id, user["id"], message, now),
        )
        if session["title"] == "Nueva conversación":
            title = message[:60].strip() or "Nueva conversación"
            db.execute(
                "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ? AND user_id = ?",
                (title, now, session_id, user["id"]),
            )
    try:
        result = await run_agentos(
            os.getenv("AGENTOS_INTERNAL_URL", "http://127.0.0.1:7782"),
            AGENT_ID,
            user["id"],
            session_id,
            message,
        )
    except httpx.TimeoutException as error:
        logger.exception("AgentOS run timed out")
        raise HTTPException(status_code=504, detail="AgentOS excedió el tiempo de espera. Inténtalo otra vez.") from error
    content = result.get("content")
    if not isinstance(content, str) or not content.strip():
        raise HTTPException(status_code=502, detail="AgentOS terminó el run sin devolver texto.")
    with connection() as db:
        db.execute(
            "INSERT INTO messages (session_id, user_id, role, content, created_at) "
            "VALUES (?, ?, 'assistant', ?, ?)",
            (session_id, user["id"], content, utc_now()),
        )
        db.execute(
            "UPDATE sessions SET updated_at = ? WHERE id = ? AND user_id = ?",
            (utc_now(), session_id, user["id"]),
        )
    return {
        "session_id": session_id,
        "run_id": result.get("run_id"),
        "content": content,
    }


@router.post("/knowledge/documents", status_code=201, tags=["Vector knowledge"])
async def upload_document(
    file: UploadFile = File(...),
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, Any]:
    filename = (file.filename or "").replace("\\", "/").rsplit("/", 1)[-1].strip()
    if not filename or filename in {".", ".."}:
        raise HTTPException(status_code=400, detail="El archivo debe tener un nombre válido.")
    content = bytearray()
    try:
        while True:
            block = await file.read(64 * 1024)
            if not block:
                break
            if len(content) + len(block) > MAX_FILE_BYTES:
                raise HTTPException(status_code=413, detail="El archivo supera el límite de 5 MB.")
            content.extend(block)
    finally:
        await file.close()
    try:
        text = extract_text(filename, bytes(content))
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    documents = chunk_document(filename, text, user["id"])
    vector_db = get_vector_db()
    try:
        await run_in_threadpool(
            vector_db.insert,
            content_hash=hashlib.sha256(text.encode("utf-8")).hexdigest(),
            documents=documents,
            user_id=user["id"],
        )
    except Exception as error:
        logger.exception("Qdrant could not index uploaded document")
        raise HTTPException(status_code=502, detail="No se pudo indexar el documento en Qdrant.") from error
    return {
        "filename": filename,
        "chunks": len(documents),
        "chunk_size": CHUNK_SIZE,
        "overlap": CHUNK_OVERLAP,
    }


@router.post("/knowledge/search", tags=["Vector knowledge"])
async def search_knowledge(
    request: SearchRequest,
    user: dict[str, Any] = Depends(get_current_user),
) -> dict[str, list[dict[str, Any]]]:
    vector_db = get_vector_db()
    try:
        documents = await run_in_threadpool(
            vector_db.search,
            query=request.query.strip(),
            limit=4,
            user_id=user["id"],
        )
    except Exception as error:
        logger.exception("Qdrant knowledge search failed")
        raise HTTPException(status_code=502, detail="Falló la búsqueda en Qdrant.") from error
    return {
        "results": [
            {
                "filename": document.meta_data.get("source_filename", document.name or "Documento"),
                "chunk": document.meta_data.get("chunk"),
                "content": document.content,
            }
            for document in documents
        ]
    }


@router.get("/knowledge/stats", tags=["Vector knowledge"])
def knowledge_stats(user: dict[str, Any] = Depends(get_current_user)) -> dict[str, int | str]:
    vector_db = get_vector_db()
    count = vector_db.client.count(
        collection_name=vector_db.collection,
        count_filter=qdrant_models.Filter(
            must=[
                qdrant_models.FieldCondition(
                    key="user_id",
                    match=qdrant_models.MatchValue(value=user["id"]),
                )
            ]
        ),
        exact=True,
    )
    return {"database": "Qdrant (persistente en disco)", "chunks": count.count}
