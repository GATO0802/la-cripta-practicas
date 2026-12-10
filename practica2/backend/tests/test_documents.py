import pytest

from app.documents import CHUNK_OVERLAP, CHUNK_SIZE, chunk_document, extract_text


def test_text_upload_is_split_with_the_declared_overlap():
    text = "A" * 2500
    documents = chunk_document("manual.txt", text, "user-1")

    assert [len(document.content) for document in documents] == [1000, 1000, 800]
    assert documents[0].content[-CHUNK_OVERLAP:] == documents[1].content[:CHUNK_OVERLAP]
    assert documents[1].content[-CHUNK_OVERLAP:] == documents[2].content[:CHUNK_OVERLAP]
    assert documents[0].meta_data["source_filename"] == "manual.txt"
    assert documents[0].meta_data["chunk"] == 1
    assert CHUNK_SIZE == 1000


def test_upload_rejects_unsupported_extensions():
    with pytest.raises(ValueError, match="PDF, TXT y MD"):
        extract_text("secreto.exe", b"texto")


def test_upload_rejects_empty_text():
    with pytest.raises(ValueError, match="vacío"):
        extract_text("manual.txt", b"")
