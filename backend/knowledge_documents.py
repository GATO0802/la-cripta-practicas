from io import BytesIO
from pathlib import Path

from agno.knowledge.chunking.fixed import FixedSizeChunking
from agno.knowledge.reader.text_reader import TextReader
from pypdf import PdfReader
from pypdf.errors import PdfReadError

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_PDF_PAGES = 200
MAX_EXTRACTED_CHARS = 100_000
CHUNK_SIZE_CHARS = 1000
CHUNK_OVERLAP_CHARS = 150
SUPPORTED_EXTENSIONS = {".txt", ".md", ".pdf"}


def extract_document_text(filename: str, content: bytes) -> str:
    extension = Path(filename).suffix.lower()
    if extension not in SUPPORTED_EXTENSIONS:
        raise ValueError("Formato no compatible. Sube archivos PDF, TXT o MD.")
    if not content:
        raise ValueError("El archivo está vacío.")
    if len(content) > MAX_UPLOAD_BYTES:
        raise ValueError("El archivo supera el límite de 10 MB.")

    if extension == ".pdf":
        try:
            pdf = PdfReader(BytesIO(content), strict=False)
        except PdfReadError as error:
            raise ValueError("El PDF no se pudo leer; comprueba que no esté dañado.") from error
        if pdf.is_encrypted:
            raise ValueError("No se admiten PDF protegidos con contraseña.")
        if len(pdf.pages) > MAX_PDF_PAGES:
            raise ValueError(f"El PDF supera el límite de {MAX_PDF_PAGES} páginas.")
        text = "\n".join(page.extract_text() or "" for page in pdf.pages)
    else:
        try:
            text = content.decode("utf-8-sig")
        except UnicodeDecodeError as error:
            raise ValueError("El archivo de texto debe estar codificado en UTF-8.") from error

    text = text.strip()
    if not text:
        raise ValueError("No se encontró texto extraíble en el archivo.")
    if len(text) > MAX_EXTRACTED_CHARS:
        raise ValueError(
            f"El documento supera el límite de {MAX_EXTRACTED_CHARS:,} caracteres extraídos."
        )
    return text


def create_document_reader() -> TextReader:
    return TextReader(
        chunking_strategy=FixedSizeChunking(
            chunk_size=CHUNK_SIZE_CHARS,
            overlap=CHUNK_OVERLAP_CHARS,
        )
    )
