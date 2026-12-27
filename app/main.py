"""Document Editor - a legitimate Canva-like design and document editor.

Python (FastAPI) serves the web UI and handles project storage, PDF page
rendering, editable Word-copy extraction and PDF export.

Boundary by design: an opened PDF is rendered as a locked page image.
Users can add visible text, notes, highlights, form fields and signatures
on top. The original PDF text is never replaced, matched, whited-out or
otherwise disguised, and no metadata spoofing is provided.
"""
from __future__ import annotations

import base64
import io
import json
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

import pymupdf
from docx import Document
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as pdf_canvas

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "app" / "static"
DATA_DIR = BASE_DIR / "data" / "projects"
DATA_DIR.mkdir(parents=True, exist_ok=True)

MAX_UPLOAD_BYTES = 20 * 1024 * 1024
MAX_PDF_PAGES = 30

app = FastAPI(title="Document Editor", version="1.0.0")


class ProjectSave(BaseModel):
    name: str = Field(default="Untitled design", max_length=120)
    project: dict


class PdfExport(BaseModel):
    png_data_url: str
    width: int = Field(gt=0, le=10000)
    height: int = Field(gt=0, le=10000)


def _safe_id(value: str) -> str:
    if not re.fullmatch(r"[a-f0-9]{32}", value):
        raise HTTPException(status_code=404, detail="Project not found")
    return value


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "app": "document-editor", "version": "1.0.0"}


@app.post("/api/projects")
def save_project(payload: ProjectSave) -> dict:
    project_id = uuid.uuid4().hex
    record = {
        "id": project_id,
        "name": payload.name.strip() or "Untitled design",
        "saved_at": datetime.now(timezone.utc).isoformat(),
        "project": payload.project,
    }
    (DATA_DIR / f"{project_id}.json").write_text(
        json.dumps(record, ensure_ascii=False), encoding="utf-8"
    )
    return {"id": project_id, "name": record["name"], "saved_at": record["saved_at"]}


@app.get("/api/projects")
def list_projects() -> dict:
    items = []
    for path in sorted(DATA_DIR.glob("*.json"), key=lambda p: p.stat().st_mtime, reverse=True):
        try:
            record = json.loads(path.read_text(encoding="utf-8"))
            items.append(
                {"id": record["id"], "name": record["name"], "saved_at": record["saved_at"]}
            )
        except (ValueError, KeyError, OSError):
            continue
    return {"projects": items}


@app.get("/api/projects/{project_id}")
def load_project(project_id: str) -> dict:
    path = DATA_DIR / f"{_safe_id(project_id)}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Project not found")
    return json.loads(path.read_text(encoding="utf-8"))


@app.delete("/api/projects/{project_id}")
def delete_project(project_id: str) -> dict:
    path = DATA_DIR / f"{_safe_id(project_id)}.json"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Project not found")
    path.unlink()
    return {"deleted": True}


async def _read_upload(file: UploadFile) -> bytes:
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="The uploaded file is empty")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File is larger than 20 MB")
    return data


def _open_pdf(data: bytes) -> pymupdf.Document:
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception as exc:  # PyMuPDF raises several error types
        raise HTTPException(status_code=400, detail="That file is not a readable PDF") from exc
    if doc.page_count == 0:
        raise HTTPException(status_code=400, detail="The PDF has no pages")
    return doc


@app.post("/api/pdf/open")
async def open_pdf(file: UploadFile = File(...)) -> JSONResponse:
    """Render PDF pages as locked background images for visible annotation."""
    data = await _read_upload(file)
    doc = _open_pdf(data)
    pages = []
    for index in range(min(doc.page_count, MAX_PDF_PAGES)):
        page = doc[index]
        pixmap = page.get_pixmap(dpi=150)
        pages.append(
            {
                "page": index + 1,
                "width": round(page.rect.width),
                "height": round(page.rect.height),
                "image": "data:image/png;base64,"
                + base64.b64encode(pixmap.tobytes("png")).decode("ascii"),
                "text": page.get_text("text").strip(),
            }
        )
    return JSONResponse(
        {
            "filename": file.filename or "document.pdf",
            "page_count": doc.page_count,
            "pages_returned": len(pages),
            "pages": pages,
            "notice": "Original PDF text stays unchanged. Anything you add is a visible addition on top.",
        }
    )


@app.post("/api/pdf/word-copy")
async def word_copy(file: UploadFile = File(...)) -> Response:
    """Extract PDF text into a clearly marked editable Word document."""
    data = await _read_upload(file)
    doc = _open_pdf(data)
    word = Document()
    word.add_heading("Edited copy — not the original document", level=1)
    word.add_paragraph(
        f"Source file: {file.filename or 'document.pdf'} | "
        f"Created: {datetime.now(timezone.utc).strftime('%d %B %Y')}"
    )
    word.add_paragraph(
        "This editable copy was extracted from the PDF text. "
        "It is not the original document and should not be presented as one."
    )
    for index in range(min(doc.page_count, MAX_PDF_PAGES)):
        word.add_heading(f"Page {index + 1}", level=2)
        text = doc[index].get_text("text").strip()
        if text:
            for paragraph in text.split("\n"):
                if paragraph.strip():
                    word.add_paragraph(paragraph.strip())
        else:
            word.add_paragraph("[No selectable text was found on this page.]")
    buffer = io.BytesIO()
    word.save(buffer)
    return Response(
        content=buffer.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": 'attachment; filename="edited-copy.docx"'},
    )


@app.post("/api/export/pdf")
def export_pdf(payload: PdfExport) -> Response:
    """Wrap the exported design image in a one-page PDF."""
    match = re.fullmatch(r"data:image/png;base64,([A-Za-z0-9+/=]+)", payload.png_data_url)
    if not match:
        raise HTTPException(status_code=400, detail="Expected a PNG data URL")
    try:
        png = base64.b64decode(match.group(1), validate=True)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Invalid PNG data") from exc
    buffer = io.BytesIO()
    page = pdf_canvas.Canvas(buffer, pagesize=(payload.width, payload.height))
    page.setTitle("Document Editor design")
    try:
        page.drawImage(
            ImageReader(io.BytesIO(png)), 0, 0, width=payload.width, height=payload.height
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid PNG image") from exc
    page.showPage()
    page.save()
    return Response(
        content=buffer.getvalue(),
        media_type="application/pdf",
        headers={"Content-Disposition": 'attachment; filename="design.pdf"'},
    )


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")
