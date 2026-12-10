import hashlib
import io
from pathlib import PurePath
from uuid import uuid5, NAMESPACE_URL

from agno.knowledge.document import Document
from pypdf import PdfReader

CHUNK_SIZE = 1000
CHUNK_OVERLAP = 150
MAX_FILE_BYTES = 5 * 1024 * 1024
MAX_TEXT_CHARS = 100_000
ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md"}


def extract_text(filename: str, content: bytes) -> str:
    extension = PurePath(filename).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise ValueError("Solo se permiten archivos PDF, TXT y MD.")
    if not content:
        raise ValueError("El archivo está vacío.")
    if len(content) > MAX_FILE_BYTES:
        raise ValueError("El archivo supera el límite de 5 MB.")
    if extension == ".pdf":
        try:
            text = "\n".join(page.extract_text() or "" for page in PdfReader(io.BytesIO(content)).pages)
        except Exception as error:
            raise ValueError("No se pudo leer el PDF; comprueba que no esté protegido o dañado.") from error
    else:
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            raise ValueError("El archivo de texto debe estar codificado en UTF-8.") from error
    text = text.strip()
    if not text:
        raise ValueError("No se encontró texto extraíble en el archivo.")
    if len(text) > MAX_TEXT_CHARS:
        raise ValueError("El texto extraído supera el límite de 100 000 caracteres.")
    return text


def chunk_document(filename: str, text: str, user_id: str) -> list[Document]:
    chunks: list[Document] = []
    start = 0
    chunk_number = 1
    content_hash = hashlib.sha256(text.encode("utf-8")).hexdigest()
    while start < len(text):
        end = min(start + CHUNK_SIZE, len(text))
        value = text[start:end]
        stable_id = uuid5(
            NAMESPACE_URL,
            f"{user_id}:{filename}:{content_hash}:{chunk_number}",
        )
        chunks.append(
            Document(
                id=str(stable_id),
                name=filename,
                content=value,
                meta_data={
                    "source_filename": filename,
                    "chunk": chunk_number,
                    "chunk_size": len(value),
                },
            )
        )
        if end == len(text):
            break
        start = end - CHUNK_OVERLAP
        chunk_number += 1
    return chunks
