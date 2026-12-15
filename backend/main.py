import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from agno.agent import Agent
from agno.db.sqlite import SqliteDb
from agno.knowledge.embedder.google import GeminiEmbedder
from agno.knowledge.knowledge import Knowledge
from agno.models.google import Gemini
from agno.os import AgentOS
from agno.tools.duckduckgo import DuckDuckGoTools
from agno.tools.newspaper4k import Newspaper4kTools
from agno.vectordb.lancedb import LanceDb
from agno.vectordb.search import SearchType
from knowledge_api import create_knowledge_router
from telegram_bot import configure_telegram
from whatsapp import WhatsAppConfig, create_whatsapp_router

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "tmp"

load_dotenv(BASE_DIR / ".env")
DATA_DIR.mkdir(exist_ok=True)

gemini_model = os.getenv("GEMINI_MODEL", "gemini-3.8-flash")
google_api_key = os.getenv("GOOGLE_API_KEY")
gemini_thinking_level = os.getenv("GEMINI_THINKING_LEVEL", "low").strip().lower()
if gemini_thinking_level not in {"low", "medium", "high"}:
    raise ValueError("GEMINI_THINKING_LEVEL debe ser low, medium o high.")

search_knowledge = os.getenv("AGENT_SEARCH_KNOWLEDGE", "true").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}

db = SqliteDb(db_file=str(DATA_DIR / "agno.db"))
knowledge = Knowledge(
    vector_db=LanceDb(
        table_name="agno_knowledge",
        uri=str(DATA_DIR / "lancedb"),
        embedder=GeminiEmbedder(api_key=google_api_key),
        search_type=SearchType.vector,
    )
)

def create_agent(name: str, role_instructions: list[str] | None = None) -> Agent:
    instructions = [
        "Responde siempre en español.",
        "Mantén el contexto de la conversación y entiende los mensajes breves como referencias a solicitudes anteriores; pregunta solo si realmente falta información.",
        "Usa la búsqueda web solo si la pregunta requiere información reciente o el usuario pide fuentes; para preguntas generales responde directamente.",
        "Distingue claramente los hechos de las inferencias.",
        "Analiza los archivos e imágenes adjuntos cuando el usuario pregunte por ellos; si no puedes leer un formato, dilo claramente.",
        "Muestra solo la respuesta final al usuario. No escribas encabezados como 'Thinking Process' ni reveles razonamiento interno; si te preguntan cómo llegaste a una conclusión, ofrece solo un resumen breve.",
    ]
    if search_knowledge:
        instructions.append(
            "Consulta la base de conocimiento cuando la pregunta trate sobre los documentos cargados o sobre Agno; no la busques para preguntas generales."
        )
    instructions.extend(role_instructions or [])

    return Agent(
        name=name,
        model=Gemini(
            id=gemini_model,
            api_key=google_api_key,
            thinking_level=gemini_thinking_level,
            include_thoughts=False,
            retries=1,
            delay_between_retries=2,
            exponential_backoff=True,
        ),
        fallback_models=[
            Gemini(
                id="gemini-3.6-flash",
                api_key=google_api_key,
                thinking_level=gemini_thinking_level,
                include_thoughts=False,
            ),
            Gemini(
                id="gemini-3.5-flash-lite",
                api_key=google_api_key,
                thinking_level=gemini_thinking_level,
                include_thoughts=False,
            ),
        ],
        tools=[DuckDuckGoTools(), Newspaper4kTools(enable_read_article=True)],
        knowledge=knowledge,
        search_knowledge=search_knowledge,
        db=db,
        add_history_to_context=True,
        num_history_runs=10,
        instructions=instructions,
        markdown=True,
    )


agent = create_agent("Asistente")
research_agent = create_agent(
    "Investigador web",
    [
        "Investiga preguntas que necesiten información actual; busca fuentes fiables y separa los datos confirmados de las conclusiones.",
        "Incluye enlaces o nombres de las fuentes consultadas cuando uses la búsqueda web.",
    ],
)
document_agent = create_agent(
    "Lector de archivos",
    [
        "Prioriza leer y explicar los archivos e imágenes que adjunte el usuario.",
        "Resume documentos con sus ideas principales y menciona el nombre del archivo analizado.",
        "No inventes contenido que no aparezca en los archivos.",
    ],
)
writing_agent = create_agent(
    "Redactor",
    [
        "Ayuda a redactar, corregir, resumir y adaptar textos al tono y formato que solicite el usuario.",
        "Si falta el propósito o el público del texto, pregunta antes de asumirlo.",
    ],
)

base_app = FastAPI()
base_app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
base_app.include_router(create_knowledge_router(knowledge))
base_app.include_router(
    create_whatsapp_router(
        assistant=agent,
        database_path=DATA_DIR / "whatsapp_messages.db",
        config=WhatsAppConfig.from_env(),
    )
)
configure_telegram(base_app, agent)

agent_os = AgentOS(
    agents=[agent, research_agent, document_agent, writing_agent],
    db=db,
    mcp=True,
    base_app=base_app,
    on_route_conflict="preserve_base_app",
)
app = agent_os.get_app()

if __name__ == "__main__":
    agent_os.serve(app="main:app", host="localhost", port=7777, reload=True)
