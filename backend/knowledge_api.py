from pathlib import Path

from agno.knowledge.knowledge import Knowledge
from fastapi import APIRouter, File, HTTPException, UploadFile
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from knowledge_documents import (
    CHUNK_OVERLAP_CHARS,
    CHUNK_SIZE_CHARS,
    MAX_UPLOAD_BYTES,
    create_document_reader,
    extract_document_text,
)


class KnowledgeSearchRequest(BaseModel):
    query: str = Field(min_length=1, max_length=300)


def create_knowledge_router(knowledge: Knowledge) -> APIRouter:
    router = APIRouter(prefix="/knowledge", tags=["Knowledge"])

    @router.post("/documents", status_code=201)
    async def upload_knowledge_document(file: UploadFile = File(...)) -> dict[str, str | int]:
        filename = Path(file.filename or "").name.strip()
        if not filename or filename in {".", ".."}:
            raise HTTPException(status_code=400, detail="El archivo debe tener un nombre válido.")

        content = bytearray()
        try:
            while True:
                block = await file.read(64 * 1024)
                if not block:
                    break
                if len(content) + len(block) > MAX_UPLOAD_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail="El archivo supera el límite de 10 MB.",
                    )
                content.extend(block)

            try:
                text = extract_document_text(filename, bytes(content))
            except ValueError as error:
                raise HTTPException(status_code=422, detail=str(error)) from error
        finally:
            await file.close()

        await run_in_threadpool(
            knowledge.insert,
            name=filename,
            text_content=text,
            metadata={"source_filename": filename},
            reader=create_document_reader(),
            skip_if_exists=True,
        )

        return {
            "filename": filename,
            "status": "indexed",
            "chunk_size_chars": CHUNK_SIZE_CHARS,
            "chunk_overlap_chars": CHUNK_OVERLAP_CHARS,
        }

    @router.post("/search")
    async def search_knowledge_documents(
        request: KnowledgeSearchRequest,
    ) -> dict[str, list[dict[str, object]]]:
        query = request.query.strip()
        if not query:
            raise HTTPException(status_code=422, detail="Escribe una consulta de búsqueda.")

        documents = await run_in_threadpool(
            knowledge.search,
            query,
            max_results=3,
        )
        results: list[dict[str, object]] = []
        for document in documents:
            metadata = document.meta_data or {}
            results.append(
                {
                    "filename": metadata.get("source_filename") or document.name or "Documento",
                    "chunk": metadata.get("chunk"),
                    "content": document.content,
                }
            )
        return {"results": results}

    return router
