"""FastAPI application factory.

Uploads are processed fully in memory and are never written to disk.
User-facing error messages are in Indonesian.
"""

import json
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Protocol

from fastapi import FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.formparsers import MultiPartParser

from backend.imaging import DicomUnavailableError, ImageDecodeError
from backend.practice import ATTRIBUTION, CaseBank, PracticeInputError, PracticeService, UnknownCaseError
from backend.schemas import (
    EngineMode,
    ErrorResponse,
    GroundingOutput,
    GroundResponse,
    HealthResponse,
    ModelInfo,
    ModelRef,
    PracticeCase,
    PracticeCasesResponse,
    PracticeCheckRequest,
    PracticeCheckResponse,
)

MAX_UPLOAD_BYTES = 20 * 1024 * 1024  # 20 MB per image
# Room for multipart boundaries + the `sentences` field on top of the image.
MAX_REQUEST_BYTES = MAX_UPLOAD_BYTES + 1 * 1024 * 1024
ALLOWED_EXTENSIONS = (".png", ".jpg", ".jpeg", ".dcm")
MAX_SENTENCES = 50
MAX_SENTENCE_CHARS = 1000

# Starlette spools multipart files larger than 1 MB to a temp file on disk.
# Raise the threshold above our request limit so uploads always stay in memory;
# larger requests are rejected by the Content-Length check before parsing.
MultiPartParser.spool_max_size = MAX_REQUEST_BYTES

MSG_TOO_LARGE = "Ukuran file melebihi batas 20 MB."
MSG_BAD_TYPE = "Format file tidak didukung. Gunakan PNG, JPG, JPEG, atau DICOM (.dcm)."
MSG_BAD_IMAGE = "File tidak dapat dibaca sebagai gambar rontgen yang valid."
MSG_NO_BANK = "Bank kasus latihan belum tersedia di server."
MSG_NO_CASE = "Kasus latihan tidak ditemukan."
MSG_NO_DICOM = (
    "Server belum mendukung DICOM karena paket pydicom belum terpasang. "
    "Unggah gambar PNG atau JPG, atau pasang pydicom di server."
)


class GroundingEngine(Protocol):
    """MockEngine / Engine. An engine may also define `load()`; it is called once at startup."""

    mode: EngineMode
    device_type: Literal["cuda", "cpu"]
    model_loaded: bool

    def info(self) -> ModelInfo: ...

    def ground(self, image_bytes: bytes, filename: str, sentences: list[str]) -> GroundingOutput: ...


def _parse_sentences(raw: str) -> list[str]:
    try:
        value = json.loads(raw)
    except json.JSONDecodeError:
        raise HTTPException(400, "Field 'sentences' harus berupa JSON array berisi teks.")
    if not isinstance(value, list) or not all(isinstance(s, str) for s in value):
        raise HTTPException(400, "Field 'sentences' harus berupa JSON array berisi teks.")
    sentences = [s.strip() for s in value if s.strip()]
    if not sentences:
        raise HTTPException(400, "Masukkan minimal satu kalimat laporan.")
    if len(sentences) > MAX_SENTENCES:
        raise HTTPException(400, f"Jumlah kalimat maksimal {MAX_SENTENCES}.")
    if any(len(s) > MAX_SENTENCE_CHARS for s in sentences):
        raise HTTPException(400, f"Setiap kalimat maksimal {MAX_SENTENCE_CHARS} karakter.")
    return sentences


async def _read_upload(image: UploadFile) -> tuple[bytes, str]:
    filename = image.filename or ""
    if not filename.lower().endswith(ALLOWED_EXTENSIONS):
        raise HTTPException(400, MSG_BAD_TYPE)
    data = await image.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, MSG_TOO_LARGE)
    if not data:
        raise HTTPException(400, "File gambar kosong.")
    return data, filename


def build_app(
    engine: GroundingEngine, static_dir: str | Path | None = None, case_bank: CaseBank | None = None
) -> FastAPI:
    """`case_bank`: cases for "Coba sendiri" (None: its endpoints answer 503)."""
    practice = PracticeService(case_bank) if case_bank is not None else None

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        # Load model weights once, before the first request (MockEngine has nothing to load).
        load = getattr(engine, "load", None)
        if callable(load):
            await run_in_threadpool(load)
        yield

    app = FastAPI(
        title="Radiology Report Grounder", docs_url="/api/docs", openapi_url="/api/openapi.json", lifespan=lifespan
    )
    error_responses = {400: {"model": ErrorResponse}, 413: {"model": ErrorResponse}}

    @app.middleware("http")
    async def limit_upload_size(request: Request, call_next):
        # Reject oversized uploads before the multipart body is parsed.
        if request.method == "POST" and request.url.path == "/api/ground":
            length = request.headers.get("content-length")
            if length is None:
                return JSONResponse({"detail": "Header Content-Length wajib disertakan."}, status_code=411)
            if not length.isdigit() or int(length) > MAX_REQUEST_BYTES:
                return JSONResponse({"detail": MSG_TOO_LARGE}, status_code=413)
        return await call_next(request)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, exc: RequestValidationError):
        missing = sorted({str(e["loc"][-1]) for e in exc.errors() if e.get("type") == "missing"})
        if missing:
            detail = f"Field wajib tidak ditemukan: {', '.join(missing)}."
        else:
            detail = "Permintaan tidak valid."
        return JSONResponse({"detail": detail}, status_code=400)

    @app.get("/api/health", response_model=HealthResponse)
    def health() -> HealthResponse:
        # Plain sync endpoint: runs in the threadpool, so it answers while a forward pass runs.
        return HealthResponse(
            status="ok", mode=engine.mode, device=engine.device_type, model_loaded=engine.model_loaded
        )

    @app.get("/api/model-info", response_model=ModelInfo)
    def model_info() -> ModelInfo:
        return engine.info()

    @app.post("/api/ground", response_model=GroundResponse, responses=error_responses)
    async def ground(image: UploadFile = File(...), sentences: str = Form(...)) -> GroundResponse:
        sentence_list = _parse_sentences(sentences)
        data, filename = await _read_upload(image)

        started = time.perf_counter()
        try:
            output = await run_in_threadpool(engine.ground, data, filename, sentence_list)
        except DicomUnavailableError:
            raise HTTPException(400, MSG_NO_DICOM)
        except ImageDecodeError:
            raise HTTPException(400, MSG_BAD_IMAGE)
        except NotImplementedError:
            raise HTTPException(501, "Mode model belum tersedia.")
        latency_ms = round((time.perf_counter() - started) * 1000)

        info = engine.info()
        # After inference (not timed): is this a practice-case image? Only its id leaves the server here.
        case_id = await run_in_threadpool(practice.recognize, data, filename) if practice else None
        return GroundResponse(
            image=output.image,
            results=output.results,
            model=ModelRef(version=info.version, backbone=info.backbone),
            latency_ms=latency_ms,
            practice_case_id=case_id,
        )

    # --- "Coba sendiri": the radiologist's boxes and the model output only leave the server in /check ---
    def _practice() -> PracticeService:
        if practice is None:
            raise HTTPException(503, MSG_NO_BANK)
        return practice

    @app.get("/api/practice/cases", response_model=PracticeCasesResponse)
    def practice_cases() -> PracticeCasesResponse:
        cases = [
            PracticeCase(**c, image_url=f"/api/practice/cases/{c['case_id']}/image") for c in _practice().public_cases()
        ]
        return PracticeCasesResponse(cases=cases, attribution=ATTRIBUTION)

    @app.get("/api/practice/cases/{case_id}/image", response_class=Response)
    def practice_image(case_id: str) -> Response:
        service = _practice()
        case = service.bank.get(case_id)
        if case is None:
            raise HTTPException(404, MSG_NO_CASE)
        # Usually JPEG (smaller than the stored PNG); the bank only changes with a redeploy: cache for a day.
        data, media_type = service.bank.display_image(case)
        return Response(data, media_type=media_type, headers={"Cache-Control": "public, max-age=86400"})

    @app.post("/api/practice/check", response_model=PracticeCheckResponse, responses=error_responses)
    def practice_check(body: PracticeCheckRequest) -> PracticeCheckResponse:
        # case_id null (own image) works without a bank too: every sentence is compared with the model.
        service = practice or PracticeService(None)
        try:
            items = service.check(body.case_id, [it.model_dump() for it in body.items])
        except UnknownCaseError:
            raise HTTPException(404, MSG_NO_CASE)
        except PracticeInputError as exc:
            raise HTTPException(400, str(exc))
        return PracticeCheckResponse(case_id=body.case_id, items=items)

    @app.api_route("/api/{_path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    def api_not_found(_path: str):
        return JSONResponse({"detail": "Endpoint API tidak ditemukan."}, status_code=404)

    if static_dir is not None:
        _mount_spa(app, Path(static_dir))
    return app


def _mount_spa(app: FastAPI, static_dir: Path) -> None:
    """Serve the built frontend, falling back to index.html for client-side routes."""
    root = static_dir.resolve()
    index = root / "index.html"

    @app.get("/{full_path:path}", include_in_schema=False)
    def spa(full_path: str):
        if not index.is_file():
            return JSONResponse(
                {"detail": "Frontend belum di-build. Jalankan 'npm run build' di folder frontend."},
                status_code=404,
            )
        candidate = (root / full_path).resolve()
        if full_path and candidate.is_relative_to(root) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(index)
