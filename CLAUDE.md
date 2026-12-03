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
- Base deps in `backend/requirements.txt` include pydicom + numpy (DICOM uploads work in mock mode too).
  Model deps live in `backend/requirements-model.txt` (torch, transformers==4.57.6).
- `backend/imaging.py` `load_image(bytes, filename) -> PIL.Image` ("L", 8-bit, no metadata): PNG/JPG get EXIF
  orientation applied; DICOM reads only pixel_array -> modality LUT -> VOI LUT/window -> MONOCHROME1 inversion ->
  min-max to 0..255. Never return, log or echo DICOM tags. Missing pydicom -> `DicomUnavailableError` -> 400.
  Both engines must decode through `load_image`.
- Frontend: Vite + React + TS, React Router v8, Tailwind v4, shadcn/ui (radix base, `cn` package),
  TanStack Query, Zod v4, react-zoom-pan-pinch. Dev server proxies `/api` -> `http://localhost:8000`.
  Add shadcn components with `npx shadcn add <name>` inside `frontend/` (CLI is a devDependency).
- Deploy target: Modal (`modal_app.py` is a stub).
- Environment: Windows 11, PowerShell. All commands must work in PowerShell.

## API contract (must match exactly)

Defined in `backend/schemas.py`; mirrored as TS types + Zod schemas in `frontend/src/lib/api.ts`.
Change both together.

- `GET /api/health` -> `{"status":"ok","mode":"mock"|"model"}`
- `GET /api/model-info` -> `{"version":"v1","backbone":"swin-t","updated":"2026-12-01","metrics":{...}}`
  with nested metrics, every value `float | int | null` (null = not measured, UI shows `[nilai]`/`[jumlah]`):
  `main.{ours,zero_shot,medrpg}.{ap50,ap50_95,acc1,miou,abstain_acc,auroc}`,
  `dataset.{train,val,test}.{studies,sentences,boxes}`, `per_finding_ap50: {<label>: value}`,
  `location.{original_acc1,swapped_moved,zero_shot_swapped_moved}`. MockEngine returns all null (`{}` findings).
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
- Mock: image size via `load_image`, fixed relative boxes per sentence index, `found=false` for sentences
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
- Added from the page designs (`design/*.dc.html`): accent-border `#9fd8dc`, text-secondary `#424a53`,
  text-subtle `#8c959f` (icons only), border-strong `#c9ced4`, divider `#eef0f2`,
  surface-inverse `#1f2328` / -hover `#2b2b2b`, viewer-text-muted `#9aa4ae`, viewer-placeholder `#2a2f35`,
  box-1-ink `#062b2e`, box-2-ink `#1f1306`, box-2-text `#8a4a0b`, warning-border `#f0d9a8`, warning-icon `#8a5a00`
- Added from `design/analisis.dc.html`: control-border / control-disabled `#d0d7de` (`--input` uses it),
  viewer-placeholder-strong `#3a4047`, viewer-canvas `#0b0d10`, viewer-text-strong `#f0f2f4`,
  viewer-text-secondary `#b3bcc5`, viewer-link `#7fd3d9`, viewer-control-border `#343a41`,
  viewer-dropzone-border `#3a4149`, viewer-toggle-active `#0f3f44`, viewer-overlay `rgb(10 12 15 / 0.72)`,
  box-label-ink `#101316`, danger-border `#f1b4b4`, danger-icon `#a32d2d`
- Never hardcode hex colors in components; add a token instead. Box colors in DOM use `boxColorVar(i)`
  (CSS variable); the hex list in `src/lib/boxes.ts` is only for the canvas PNG export.
- `dark:` is bound to a `.dark` class (no dark theme). Do not remove `@custom-variant dark`, or shadcn's
  `dark:` styles start following the OS theme.

## Frontend structure

- `src/components/layout/`: AppLayout (navbar, `<main>`, footer via route `handle: { footer: true }`),
  Navbar, Footer, Container (widths: text 760 / grid 960 / wide 1040), PageBadge, SectionHeading,
  Disclaimer, MetricsTable (takes a row -> column -> value object, e.g. `metrics.main` or `metrics.dataset`),
  PageSkeleton (Suspense fallback).
- Evaluation table layouts (rows/columns, findings and location rows) live in `src/lib/metrics.ts`.
- `/about` and `/analyze` are `React.lazy` pages (`src/pages/lazyPages.ts`) wrapped in `<Suspense>` in
  `router.tsx`. Vendor chunks (react / router / data) are split in `vite.config.ts` to keep every chunk
  under 500 kB; only list libraries every page needs there.
- `design/*.dc.html` are mockups from a design tool: visual reference only, never copy their syntax.
- `VITE_REPO_URL` (see `frontend/.env.example`) controls the "Kode" button; hidden when empty.
- No PadChest-GR images in the UI. Teaser uses a drawn placeholder until a licensed image is in `public/sample/`.
  `VITE_SAMPLE_IMAGE_URL` enables the "Pakai gambar contoh" link on /analyze.
- Sentence card scores: found = best box score ("skor box"), not found = `presence_score` ("skor keberadaan");
  the word "skor" has a tooltip explaining the difference (also wired via `aria-describedby`).
- `/analyze` (`handle: { workspace: true }` = full-width navbar, viewport-tall on lg):
  all state lives in `src/hooks/useAnalysis.ts` (useReducer + TanStack `useMutation`); components in
  `src/components/analyze/` (Dropzone, XrayViewer, BoxOverlay, HeatmapOverlay, LoadingOverlay,
  ReportPanel, SentenceCard, PhraseSearch, ErrorAlert). Report text is split by `src/lib/splitSentences.ts`.
- Images stay in browser memory as object URLs (`useObjectUrl`, revoked on change). Never put the image or
  the report in localStorage/sessionStorage.
- Heatmap is drawn from box geometry × score (`heatRect`/`heatOpacity` in `boxes.ts`), not from the model.
- `ApiError.kind`: `network` (fetch failed, 502/503/504, or 5xx without our JSON body) vs `http` (backend `detail`).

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
cd frontend; npm test                          # Vitest unit tests (src/**/*.test.ts)
```
