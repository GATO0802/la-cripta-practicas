import asyncio
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from agno.agent import Agent
from agno.db.sqlite import SqliteDb
from agno.filters import FilterExpr
from agno.knowledge.embedder.google import GeminiEmbedder
from agno.knowledge.knowledge import Knowledge
from agno.models.google import Gemini
from agno.os import AgentOS
from agno.tools.duckduckgo import DuckDuckGoTools
from agno.tools.newspaper4k import Newspaper4kTools
from agno.vectordb.qdrant import Qdrant

BASE_DIR = Path(__file__).resolve().parents[1]

from app.api import AGENT_ID, configure_vector_db, router
from app.database import DATA_DIR, initialize_database

QDRANT_DIR = DATA_DIR / "qdrant"
QDRANT_DIR.mkdir(parents=True, exist_ok=True)
GOOGLE_API_KEY = os.getenv("GOOGLE_API_KEY")
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")

vector_db = Qdrant(
    collection="practica2_knowledge",
    path=str(QDRANT_DIR),
    embedder=GeminiEmbedder(api_key=GOOGLE_API_KEY),
)
knowledge = Knowledge(vector_db=vector_db)
configure_vector_db(vector_db)


async def retrieve_user_knowledge(
    query: str,
    num_documents: int | None = None,
    filters: dict[str, Any] | list[FilterExpr] | None = None,
    user_id: str | None = None,
) -> list[dict[str, Any]]:
    if user_id is None:
        return []
    documents = await asyncio.to_thread(
        vector_db.search,
        query=query,
        limit=num_documents or knowledge.max_results,
        filters=filters,
        user_id=user_id,
    )
    return [document.to_dict() for document in documents]


agent_db = SqliteDb(db_file=str(DATA_DIR / "agentos.sqlite3"))
agent = Agent(
    id=AGENT_ID,
    name="Asistente de La Cripta",
    model=Gemini(
        id=GEMINI_MODEL,
        api_key=GOOGLE_API_KEY,
        thinking_level="low",
        include_thoughts=False,
        timeout=30,
        retries=1,
        delay_between_retries=2,
    ),
    fallback_models=[
        Gemini(id="gemini-3.6-flash", api_key=GOOGLE_API_KEY, include_thoughts=False, timeout=30),
        Gemini(id="gemini-3.8-flash", api_key=GOOGLE_API_KEY, include_thoughts=False, timeout=30),
    ],
    tools=[DuckDuckGoTools(), Newspaper4kTools(enable_read_article=True)],
    knowledge=knowledge,
    knowledge_retriever=retrieve_user_knowledge,
    search_knowledge=True,
    db=agent_db,
    add_history_to_context=True,
    num_history_runs=10,
    instructions=[
        "Responde siempre en español y de forma clara.",
        "Consulta la base de conocimiento cuando la pregunta trate sobre los documentos del usuario.",
        "Cuando el usuario pida buscar en la web, información actual o fuentes, debes llamar a DuckDuckGoTools.web_search antes de responder.",
        "Para consultas web, basa los datos actuales únicamente en los resultados reales de web_search e incluye enlaces directos devueltos por la herramienta.",
        "No inventes resultados ni fuentes. Si web_search no devuelve resultados o falla, dilo claramente y no presentes información sin verificar como actual.",
        "Distingue los hechos de las inferencias cuando resumas resultados web.",
    ],
    markdown=True,
)


@asynccontextmanager
async def lifespan(_: FastAPI):
    initialize_database()
    vector_db.create()
    yield


base_app = FastAPI(
    title="La Cripta - Práctica 2",
    description="Interfaz propia sobre la API REST de AgentOS con Qdrant persistente.",
    version="1.0.0",
    lifespan=lifespan,
)
base_app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://127.0.0.1:3002", "http://localhost:3002"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
base_app.include_router(router)
base_app.state.vector_db = vector_db

agent_os = AgentOS(
    agents=[agent],
    db=agent_db,
    mcp=False,
    base_app=base_app,
    on_route_conflict="preserve_base_app",
)
app = agent_os.get_app()
