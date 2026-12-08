import os
from pathlib import Path

from dotenv import load_dotenv

from agno.knowledge.embedder.google import GeminiEmbedder
from agno.knowledge.knowledge import Knowledge
from agno.vectordb.lancedb import LanceDb

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "tmp"

def main() -> None:
    load_dotenv(BASE_DIR / ".env")
    api_key = os.getenv("GOOGLE_API_KEY")
    if not api_key or api_key == "PON_AQUI_TU_CLAVE":
        raise RuntimeError("Configura una GOOGLE_API_KEY válida en backend/.env antes de cargar contenido.")

    DATA_DIR.mkdir(exist_ok=True)
    knowledge = Knowledge(
        vector_db=LanceDb(
            table_name="agno_knowledge",
            uri=str(DATA_DIR / "lancedb"),
            embedder=GeminiEmbedder(api_key=api_key),
        )
    )
    knowledge.insert(url="https://docs.agno.com/introduction")
    print("Proceso de carga finalizado; revisa el log para confirmar la inserción.")


if __name__ == "__main__":
    main()
