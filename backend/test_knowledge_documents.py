from io import BytesIO
from pathlib import Path
import unittest

from fastapi import FastAPI
from fastapi.testclient import TestClient
from agno.knowledge.document.base import Document

from knowledge_api import create_knowledge_router
from knowledge_documents import (
    CHUNK_OVERLAP_CHARS,
    CHUNK_SIZE_CHARS,
    MAX_UPLOAD_BYTES,
    create_document_reader,
    extract_document_text,
)


class FakeKnowledge:
    def __init__(self) -> None:
        self.inserted: dict[str, object] | None = None
        self.last_query = ""

    def insert(self, **kwargs: object) -> None:
        self.inserted = kwargs

    def search(self, query: str, max_results: int) -> list[Document]:
        self.last_query = query
        return [
            Document(
                name="manual.txt",
                content="El sistema conserva el historial de las sesiones.",
                meta_data={"source_filename": "manual.txt", "chunk": 1},
            )
        ][:max_results]


class KnowledgeDocumentTests(unittest.TestCase):
    def test_extracts_utf8_markdown(self) -> None:
        self.assertEqual(
            extract_document_text("notes.md", b"\xef\xbb\xbf# Titulo\nContenido"),
            "# Titulo\nContenido",
        )

    def test_rejects_unsupported_and_empty_documents(self) -> None:
        with self.assertRaisesRegex(ValueError, "Formato no compatible"):
            extract_document_text("program.exe", b"contenido")
        with self.assertRaisesRegex(ValueError, "vacío"):
            extract_document_text("notes.txt", b"")

    def test_rejects_oversized_and_non_utf8_text(self) -> None:
        with self.assertRaisesRegex(ValueError, "10 MB"):
            extract_document_text("large.txt", b"x" * (MAX_UPLOAD_BYTES + 1))
        with self.assertRaisesRegex(ValueError, "UTF-8"):
            extract_document_text("invalid.txt", b"\xff")
        with self.assertRaisesRegex(ValueError, "caracteres extraídos"):
            extract_document_text("large.txt", b"x" * 100_001)

    def test_reader_uses_fixed_chunks_with_overlap(self) -> None:
        reader = create_document_reader()
        document = Document(name="long", content=("palabra " * 400))

        chunks = reader.chunk_document(document)

        self.assertGreater(len(chunks), 1)
        self.assertEqual(CHUNK_SIZE_CHARS, 1000)
        self.assertEqual(CHUNK_OVERLAP_CHARS, 150)
        self.assertTrue(all(chunk.meta_data["chunk_size"] <= CHUNK_SIZE_CHARS for chunk in chunks))

    def test_demo_document_produces_multiple_retrievable_chunks(self) -> None:
        sample_path = Path(__file__).parent / "examples" / "manual-prueba-cripta.txt"
        text = extract_document_text(sample_path.name, sample_path.read_bytes())
        reader = create_document_reader()

        chunks = reader.read(BytesIO(text.encode("utf-8")), name=sample_path.name)

        self.assertGreater(len(chunks), 1)
        self.assertTrue(any("LUNA-4827" in chunk.content for chunk in chunks))

    def test_api_indexes_uploaded_text_and_returns_retrieved_passages(self) -> None:
        knowledge = FakeKnowledge()
        app = FastAPI()
        app.include_router(create_knowledge_router(knowledge))  # type: ignore[arg-type]
        client = TestClient(app)

        upload = client.post(
            "/knowledge/documents",
            files={"file": ("manual.txt", b"Texto de prueba para la base.", "text/plain")},
        )
        search = client.post(
            "/knowledge/search",
            json={"query": "historial de sesiones"},
        )

        self.assertEqual(upload.status_code, 201)
        self.assertEqual(upload.json()["status"], "indexed")
        self.assertEqual(
            knowledge.inserted["metadata"],  # type: ignore[index]
            {"source_filename": "manual.txt"},
        )
        reader = knowledge.inserted["reader"]  # type: ignore[index]
        self.assertEqual(reader.chunking_strategy.chunk_size, CHUNK_SIZE_CHARS)
        self.assertEqual(reader.chunking_strategy.overlap, CHUNK_OVERLAP_CHARS)
        self.assertEqual(search.status_code, 200)
        self.assertEqual(knowledge.last_query, "historial de sesiones")
        self.assertEqual(search.json()["results"][0]["filename"], "manual.txt")
        self.assertIn("historial", search.json()["results"][0]["content"])

    def test_api_rejects_an_unsupported_upload(self) -> None:
        app = FastAPI()
        app.include_router(create_knowledge_router(FakeKnowledge()))  # type: ignore[arg-type]

        response = TestClient(app).post(
            "/knowledge/documents",
            files={"file": ("malware.exe", b"not allowed", "application/octet-stream")},
        )

        self.assertEqual(response.status_code, 422)


if __name__ == "__main__":
    unittest.main()
