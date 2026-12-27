"""Smoke tests for the Document Editor API."""
import base64
import io
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import pymupdf
from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)

def make_png() -> bytes:
    from PIL import Image

    buffer = io.BytesIO()
    Image.new("RGB", (8, 8), "white").save(buffer, format="PNG")
    return buffer.getvalue()


PNG_1X1 = make_png()


def make_pdf() -> bytes:
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text((72, 72), "Hello from the original PDF")
    return doc.tobytes()


def test_health_and_home():
    assert client.get("/api/health").json()["status"] == "ok"
    home = client.get("/")
    assert home.status_code == 200
    assert "Document Editor" in home.text
    assert "Original stays original" in home.text


def test_project_save_load_delete():
    project = {"width": 800, "height": 600, "background": "#ffffff", "elements": []}
    saved = client.post("/api/projects", json={"name": "Test design", "project": project})
    assert saved.status_code == 200
    project_id = saved.json()["id"]

    loaded = client.get(f"/api/projects/{project_id}")
    assert loaded.status_code == 200
    assert loaded.json()["project"] == project

    assert any(p["id"] == project_id for p in client.get("/api/projects").json()["projects"])
    assert client.delete(f"/api/projects/{project_id}").json()["deleted"] is True
    assert client.get(f"/api/projects/{project_id}").status_code == 404


def test_pdf_open_renders_locked_page():
    res = client.post(
        "/api/pdf/open",
        files={"file": ("sample.pdf", io.BytesIO(make_pdf()), "application/pdf")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["page_count"] == 1
    assert data["pages"][0]["image"].startswith("data:image/png;base64,")
    assert "Hello from the original PDF" in data["pages"][0]["text"]
    assert "never changed" in data["notice"] or "stays unchanged" in data["notice"]


def test_word_copy_is_marked_edited():
    res = client.post(
        "/api/pdf/word-copy",
        files={"file": ("sample.pdf", io.BytesIO(make_pdf()), "application/pdf")},
    )
    assert res.status_code == 200
    assert "wordprocessingml" in res.headers["content-type"]
    from docx import Document

    doc = Document(io.BytesIO(res.content))
    text = "\n".join(p.text for p in doc.paragraphs)
    assert "Edited copy" in text
    assert "not the original document" in text
    assert "Hello from the original PDF" in text


def test_export_pdf():
    payload = {
        "png_data_url": "data:image/png;base64," + base64.b64encode(PNG_1X1).decode(),
        "width": 800,
        "height": 600,
    }
    res = client.post("/api/export/pdf", json=payload)
    assert res.status_code == 200
    assert res.content.startswith(b"%PDF")


def test_rejects_bad_pdf():
    res = client.post(
        "/api/pdf/open",
        files={"file": ("bad.pdf", io.BytesIO(b"not a pdf"), "application/pdf")},
    )
    assert res.status_code == 400
