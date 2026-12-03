# CLAUDE.md

## Project

`radiology-grounder`: web app that grounds each sentence of a chest X-ray radiology report
(Indonesian) to bounding boxes on the image. Model: fine-tuned Grounding DINO (Hugging Face
`save_pretrained` format), integrated later in `backend/engine.py`. Today the backend runs
in mock mode (`backend/engine_mock.py`).

- Backend: Python 3.11, FastAPI + Uvicorn, Pydantic v2. Entry: `uvicorn backend.main:app --reload`
  (run from repo root). `GROUNDER_MODE=mock|model` (default mock), `GROUNDER_MODEL_DIR`.
- `backend/api.py` `build_app(engine, static_dir)`: API routes + serves `frontend/dist` with SPA fallback.
- Engines (`MockEngine`, `Engine`) share one interface: `mode`, `info() -> ModelInfo`,
  `ground(image_bytes, filename, sentences) -> GroundingOutput`.
- Model deps live in `backend/requirements-model.txt` (torch, transformers==4.57.6, pydicom, pillow).
- Frontend: Vite + React + TS, React Router v8, Tailwind v4, shadcn/ui (radix base, `cn` package),
  TanStack Query, Zod v4, react-zoom-pan-pinch. Dev server proxies `/api` -> `http://localhost:8000`.
  Add shadcn components with `npx shadcn add <name>` inside `frontend/` (CLI is a devDependency).
- Deploy target: Modal (`modal_app.py` is a stub).
- Environment: Windows 11, PowerShell. All commands must work in PowerShell.

## API contract (must match exactly)

Defined in `backend/schemas.py`; mirrored as TS types + Zod schemas in `frontend/src/lib/api.ts`.
Change both together.

- `GET /api/health` -> `{"status":"ok","mode":"mock"|"model"}`
- `GET /api/model-info` -> `{"version":"v1","backbone":"swin-t","updated":"2026-12-01","metrics":{}}`
- `POST /api/ground` (multipart): `image` (PNG/JPG/DICOM file), `sentences` (JSON array string).

```json
{
  "image": {"width": 2048, "height": 2048, "preview_url": null},
  "results": [
    {"sentence": "Terdapat efusi pleura minimal di basal paru kiri.",
     "query_en": "minimal pleural effusion in left lung base",
     "found": true, "presence_score": 0.87,
     "boxes": [{"x1": 1210, "y1": 1490, "x2": 1730, "y2": 1820, "score": 0.74}]},
    {"sentence": "Tidak tampak pneumotoraks.", "query_en": "no pneumothorax",
     "found": false, "presence_score": 0.08, "boxes": []}
  ],
  "model": {"version": "v1", "backbone": "swin-t"},
  "latency_ms": 640
}
```

- Box coordinates are pixels of the ORIGINAL image; the frontend converts to % (`src/lib/boxes.ts`).
- Upload validation: only `.png/.jpg/.jpeg/.dcm`, max 20 MB. Errors return `{"detail": "<Indonesian message>"}`
  with 400 (bad input) / 413 (too large).
- Mock: image size via Pillow, fixed relative boxes per sentence index, `found=false` for sentences
  starting with "tidak tampak", 600 ms delay.

## Design tokens

Defined as CSS variables in `frontend/src/index.css` and mapped to Tailwind utilities via `@theme`
(e.g. `bg-accent`, `text-text-muted`, `bg-viewer-bg`). `accent` means the brand teal (not shadcn's
default light hover color).

- Font: Noto Sans (Google Fonts, loaded in `frontend/index.html`)
- accent `#0f6e75`, accent-dark `#0a4f54`, accent-soft `#e3f4f5`
- text `#1f2328`, text-muted `#57606a`, border `#e6e8eb`, surface-muted `#f6f8fa`
- viewer-bg `#111417`, viewer-border `#262b31`, viewer-text `#e6e8eb`
- box colors per sentence (cycled): `#3fc1c9`, `#f08a24`, `#f28fb8`, `#a98bf5`, `#7bd88f`
  (also in `frontend/src/lib/boxes.ts`)
- warning-bg `#fdf6e7`, warning-text `#5c3d00`, danger-bg `#fdecec`, danger-text `#7a1f1f`

## Rules

- Never commit model weights or data (PadChest-GR, BIMCV license). `models/`, `data/`, `*.safetensors`,
  `*.pt`, `padchest*` are gitignored.
- Uploads are processed in memory only and never written to disk (Starlette's multipart spool
  threshold is raised in `backend/api.py` for this reason).
- UI text is in Indonesian. Code, identifiers and comments are in English.

## Checks

```powershell
.\.venv\Scripts\python.exe -m pytest          # backend tests
cd frontend; npm run build; npm run lint       # type-check + build + lint
```
