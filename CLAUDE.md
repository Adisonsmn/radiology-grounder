# CLAUDE.md

## Project

`radiology-grounder`: web app that grounds each sentence of a chest X-ray radiology report
(Indonesian) to bounding boxes on the image. Model: fine-tuned Grounding DINO (Hugging Face
`save_pretrained` format) in `backend/engine.py`; `backend/engine_mock.py` is the default mock mode.

- Backend: Python 3.11, FastAPI + Uvicorn, Pydantic v2. Entry: `uvicorn backend.main:app --reload`
  (run from repo root). `GROUNDER_MODE=mock|model` (default mock),
  `GROUNDER_MODEL_DIR` (default `models/radiology_grounder_ft_tiny`, gitignored; weights never in git).
- `backend/api.py` `build_app(engine, static_dir)`: API routes + serves `frontend/dist` with SPA fallback.
- Engines (`MockEngine`, `Engine`) share one interface: `mode`, `info() -> ModelInfo`,
  `ground(image_bytes, filename, sentences) -> GroundingOutput`, optional `load()` (called once by the
  FastAPI lifespan; Modal calls it in `@modal.enter`).
- Model engine = port of the notebook's `Grounder` (`reference/*.ipynb`, local only and gitignored:
  may hold dataset paths/outputs): `engine.py` (special_token_ids, phrase_mask, postprocess, cxcywh_to_xyxy_t, load_processor),
  `grounding.py` (numpy-only: norm_text, nms_np, select_boxes, scale_boxes), `translate.py` (to_english;
  term list = model's `term_map_id_en.json` + `backend/term_map_extra.json`, longest term first;
  MT fallback only with `GROUNDER_MT=1`). Keep ported code identical to the notebook; report deviations.
  Known deviation: `ID_HINT` = notebook hint words (`NOTEBOOK_ID_HINT`) + `ID_HINT_EXTRA`, because the
  notebook only translates text containing one of its 17 hint words and sentences like "Trakea di tengah."
  reached the model in Indonesian. Only add words with a typically Indonesian spelling (never words that
  are also English: normal, di, cor, pulmo, sinus); `test_translate_coverage.py` checks English input stays
  untranslated. ("basal" in the notebook's own list is English too; kept as-is.)
  Thresholds come from the model's `thresholds.json`, never hard-coded. One sentence per forward pass.
  E1 side gating: `side_of` / `gate_side` in `grounding.py` (copied as-is from the evaluation, do not change
  their logic) run after `postprocess`, before `select_boxes`, on `query_en`; config = `thresholds.json`
  `"gating": {"enabled", "mode", "margin", "alpha"}` (`gating_config`); missing key or `enabled: false` = no
  gating (older exports). Patient's left = image right (x > 0.5).
  bf16 autocast only on CUDA (`GROUNDER_FP16=0` disables). `python -m backend.smoke_test` for a quick run.
- V2 hallucination verifier (`backend/verifier.py`): BioViL (ResNet-50 + CXR-BERT) fine-tuned on PadChest-GR
  train, v in [0,1] = sentence matches image. Files in `GROUNDER_VERIFIER_DIR` (default `models/verifier2_biovil`,
  gitignored): `verifier2_biovil_ft.pt` (fine-tuned layers + `scale_bias`) and `verifier2_config.json` (only
  `beta`, `tau_p`, `tau_b`, `biovil` used; `gating` must equal E1's). Loaded once in `Engine.load()` on the same
  device; any failure (files, packages, gating mismatch) -> warning in the log and E1 only. `biovil_input`,
  `image_embedding`, `verifier_score` are notebook code: keep identical (no mean/std normalization). Never drop
  `freeze_encoder = True` (`ImageModel.forward` overrides `torch.no_grad()`). Per request: one image embedding
  (from the `load_image` "L" image), one v per sentence on `query_en`; after `gate_side`, `verify_pred` sets
  presence x v**beta and `select_boxes` runs with V2's tau_p/tau_b. Boxes and box scores are never changed;
  the E1 decision is computed exactly as before. Base weights: BioViL image weights at revision v1.1 (md5
  checked), CXR-BERT via `get_cxr_bert()`; `python -m backend.verifier --download | --check-offline`.
- Base deps in `backend/requirements.txt` include pydicom + numpy (DICOM uploads work in mock mode too).
  Model deps live in `backend/requirements-model.txt` (torch, transformers==4.57.6, verifier deps torchvision,
  timm, scikit-image, SimpleITK). `hi-ml-multimodal==0.2.2` is installed separately, always `--no-deps`
  (its pins would downgrade torch/transformers). Never change the transformers pin without asking.
- `backend/imaging.py` `load_image(bytes, filename) -> PIL.Image` ("L", 8-bit, no metadata): PNG/JPG get EXIF
  orientation applied; DICOM reads only pixel_array -> modality LUT -> VOI LUT/window -> MONOCHROME1 inversion ->
  min-max to 0..255. Never return, log or echo DICOM tags. Missing pydicom -> `DicomUnavailableError` -> 400.
  Both engines must decode through `load_image`.
- Frontend: Vite + React + TS, React Router v8, Tailwind v4, shadcn/ui (radix base, `cn` package),
  TanStack Query, Zod v4, react-zoom-pan-pinch. Dev server proxies `/api` -> `http://localhost:8000`.
  Add shadcn components with `npx shadcn add <name>` inside `frontend/` (CLI is a devDependency).
- Deploy: Modal (`modal_app.py`): one T4 container (`max_containers=1`, `@modal.concurrent(max_inputs=8)`),
  weights in Volume `radiology-grounder-model` (model files only) mounted read-only at `/vol`,
  `frontend/dist` built locally and copied into the image. Never mount the dataset volume `padchest-gr`
  in the web container; never add models/, reference/, .env or node_modules to the image.
  Verifier files in the Volume at `/vol/verifier2_biovil`. The public BioViL/CXR-BERT base weights are baked
  into the image by `bake_biovil_base` (download + md5 + offline load with sockets blocked; failure = build
  fails); runtime keeps `HF_HUB_OFFLINE=1`.
- Environment: Windows 11, PowerShell. All commands must work in PowerShell.

## API contract (must match exactly)

Defined in `backend/schemas.py`; mirrored as TS types + Zod schemas in `frontend/src/lib/api.ts`.
Change both together.

- `GET /api/health` -> `{"status":"ok","mode":"mock"|"model","device":"cuda"|"cpu","model_loaded":bool}`
  (mock: device "cpu", model_loaded false). The /analyze loading hint depends on mode + device.
- `GET /api/model-info` -> `{"version":"v1","backbone":"swin-t","updated":"2026-12-01","metrics":{...}}`
  with nested metrics, every value `float | int | null` (null = not measured, UI shows `[nilai]`/`[jumlah]`):
  `main.{ours,ours_verifier,zero_shot,medrpg}.{ap50,ap50_95,acc1,miou,abstain_acc,auroc}`,
  `dataset.{train,val,test}.{studies,sentences,boxes}`, `per_finding_ap50: {<label>: value}`,
  `location.{original_acc1,swapped_moved,zero_shot_swapped_moved,neg_side_nacc,neg_side_auroc}`.
  Plus `metrics.zero_shot_note` (str|null, not shown in the UI), `metrics.dataset_total_boxes`, `metrics.source` (str|null),
  `metrics.verifier: {e1, v2: {hallucinations (count: negative sentences of all kinds still found),
  other_patient_found (count), other_patient_reject, wrong_side_reject, auroc, auroc_other_patient, f1,
  positives_detected}, negatives (int, total behind hallucinations), source}` (E1 vs V2 table on /about).
  MockEngine returns all null (`{}` findings). Model mode fills `main.ours` and `location.neg_side_*` from
  `model_info.json` `test_metrics`, replaced by `metrics_extra.json` `side_gating.test_metrics` (E1 test numbers,
  same key names) only when gating is on and tau_p, tau_b and every `gate_side` parameter equal
  `side_gating.config` (`side_gating_test_metrics`). `main.ours_verifier` + `metrics.verifier` come from
  `metrics_extra.json` `verifier` only when those E1 numbers apply and the loaded verifier's beta/tau_p/tau_b equal
  `verifier.config` (`verifier_test_metrics`); V2 AP50/AP50:95/Acc@1 = E1's (they use only boxes and box scores),
  V2 mIoU/N-Acc from the full V2 evaluation (N-Acc = 1 - hallucinations / negatives, checked by a test). version = `tag` + " + E1" (gating on) + " + verifier BioViL" (loaded), also in
  /api/ground `model.version`; backbone "Swin-T"; updated = `exported` date, or `verifier.updated` with the verifier;
  `main.zero_shot`, `dataset` and the three extra fields come from `backend/metrics_extra.json`
  (committed, aggregate numbers only, never patient data). medrpg, per_finding_ap50 and
  location.original_acc1/swapped_moved stay null (phase-1 numbers are not the final model's).
  The UI hides rows/columns/cards whose values are all null once model info has loaded; a null cell in a shown
  row and column reads "belum diukur". With V2 numbers the tables lead with the V2 row (`modelRows`), E1 below it.
  Also `thresholds: {"tau_p": float|null, "tau_b": float|null, "side_gating": bool, "verifier": {"beta", "tau_p",
  "tau_b"}|null}` (model: `thresholds.json`, side_gating = E1 gating on, verifier = `verifier2_config.json` when the
  verifier loaded; mock: nulls + false + null), tau shown in the PDF report header. With side_gating the
  About page shows the rule-based side limitation (`sideLimitation` in `src/lib/metrics.ts`); no notes under
  the evaluation table except "Sumber".
- `POST /api/ground` (multipart): `image` (PNG/JPG/DICOM file), `sentences` (JSON array string).

```json
{
  "image": {"width": 2048, "height": 2048, "preview_url": null},
  "results": [
    {"sentence": "Terdapat efusi pleura minimal di basal paru kiri.",
     "query_en": "minimal pleural effusion in left lung base",
     "found": true, "presence_score": 0.87,
     "boxes": [{"x1": 1210, "y1": 1490, "x2": 1730, "y2": 1820, "score": 0.74}],
     "side_check": "left"},
    {"sentence": "Tidak tampak pneumotoraks.", "query_en": "no pneumothorax",
     "found": false, "presence_score": 0.08, "boxes": [], "side_check": null}
  ],
  "model": {"version": "v1", "backbone": "swin-t"},
  "latency_ms": 640
}
```

- `verifier`: `{"v", "found", "presence_score", "boxes"}` = the V2 decision (presence x v^beta, V2 thresholds,
  same boxes/box scores as E1), or null when the verifier is not loaded. The other fields stay the E1 decision.
  Mock: a fake V2 decision for every sentence (v 0.88; 0.05 for "tidak tampak"; the 4th of every 5 rejected
  with v 0.01).
- Box coordinates are pixels of the ORIGINAL image (after EXIF orientation): ints from the mock,
  1-decimal floats from the model (`int | float` / `z.number()`); the frontend converts to % (`src/lib/boxes.ts`).
- `side_check`: `"left"|"right"` = the patient side the boxes were checked against by E1 gating; null when
  gating is off or the sentence names no single side (none / bilateral / both). Mock: as if gating were on.
  The UI shows "Verifikasi sisi: kiri/kanan" on the card, plus "R"/"L" markers on the image (no legend line).
- `image.preview_url`: model mode sends the windowed DICOM pixels as `data:image/png;base64,...` for DICOM
  input only; PNG/JPG stay null (the browser shows its own object URL).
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
- About pipeline phases `phase-{1..5}-{bg,border,ink}` (blue, gray, orange, green, purple; ink >= 6:1 on its bg)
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
- /about "Alur sistem" = `components/about/PipelineDiagram.tsx`: 5 phases (data -> query -> fine-tuning ->
  decision refinement, badge "Kontribusi utama" -> evaluation & app) as a constant `PHASES` array; dataset
  counts and the phase-5 numbers (`finalMetrics` = the emphasized row of `modelRows`) come from model info,
  the thresholds as one caption line (`thresholdSummary`). Query totals, epochs and latency are fixed text.
- `/about` and `/analyze` are `React.lazy` pages (`src/pages/lazyPages.ts`) wrapped in `<Suspense>` in
  `router.tsx`. Vendor chunks (react / router / data) are split in `vite.config.ts` to keep every chunk
  under 500 kB; only list libraries every page needs there.
- `design/*.dc.html` are mockups from a design tool: visual reference only, never copy their syntax.
- `VITE_REPO_URL` (see `frontend/.env.example`) controls the "Kode" button; hidden when empty.
- No PadChest-GR images in the UI, with one exception: the "Coba sendiri" case bank (see below), served only
  by `/api/practice/*` from `case_bank/` (gitignored) or the Modal Volume. Never commit it.
  `public/sample/cardiomegaly.png` = Wikimedia Commons "Cardiomegalia.JPG" (SCiardullo, CC BY-SA 3.0),
  resized + grayscale, attribution in `public/sample/ATTRIBUTION.md`. `VITE_SAMPLE_IMAGE_URL=/sample/cardiomegaly.png`
  enables "Coba contoh" on /analyze (loads the image + `SAMPLE_REPORT` from `src/lib/sample.ts`). The home
  teaser always shows this file (`TEASER_IMAGE_URL`) with a real /api/ground response pasted in (E1 + verifier,
  shown as the V2 decision with "kecocokan v", like the cards; rerun and paste, never edit by hand). The credit
  (`SampleCredit`) must stay visible wherever the sample image is shown.
- Sentence card scores: found = best box score ("skor box"), not found = `presence_score` ("skor keberadaan");
  the word "skor" has a tooltip explaining the difference (also wired via `aria-describedby`).
- `/analyze` (`handle: { workspace: true }` = full-width navbar, viewport-tall on lg):
  all state lives in `src/hooks/useAnalysis.ts` (useReducer + TanStack `useMutation`); components in
  `src/components/analyze/` (Dropzone, XrayViewer, BoxOverlay, HeatmapOverlay, LoadingOverlay,
  ReportPanel, SentenceCard, PhraseSearch, ErrorAlert). Report text is split by `src/lib/splitSentences.ts`.
- New analysis without reload: "Gambar baru" (viewer toolbar, left of Heatmap) = `newImage()` clears image,
  report and results and focuses "Pilih file"; "Ganti gambar" (edit mode) and dropping a file on the viewer =
  `selectFile()` replaces the image, keeps the report, clears results. Both abort the running /api/ground
  request (`AbortController`, `isAbortError` is never shown as an error); stale responses are also dropped by id.
- Images stay in browser memory as object URLs (`useObjectUrl`, revoked on change). Never put the image or
  the report in localStorage/sessionStorage.
- "Verifikasi temuan (BioViL)" checkbox (ReportPanel, results mode, only when results carry `verifier`), on by
  default: `useAnalysis` keeps the server's results and returns `results` = `shownResults(results, verify)`
  (`src/lib/verifier.ts`), which the cards, viewer, PNG and PDF all use; toggling sends no request. Cards add
  "kecocokan v = 0,47" (+ " · ditolak verifier" when E1 found it and V2 did not). PNG gets a caption band and
  the PDF header a "Verifikasi BioViL: aktif/nonaktif" line, both with the tau of the shown decision; without
  a verifier both exports stay as before.
- Heatmap is drawn from box geometry × score (`heatRect`/`heatOpacity` in `boxes.ts`), not from the model.
- "Unduh PDF" (viewer toolbar, right of "Unduh PNG", enabled when results exist): built fully in the browser,
  no API request (model info comes from the `modelInfoQuery` cache, prefetched by `useAnalysis`).
  `src/lib/exportPdf.ts` is dynamically imported (own chunk with jsPDF; never import jspdf statically).
  Pure data in `pdfReport.ts` (rows, header lines, file name `radiology-grounding-YYYYMMDD-HHmm.pdf`, texts),
  layout in `pdfDocument.ts` (A4, 15 mm margin, table repeats its header row, footer disclaimer + "Halaman X
  dari Y", sample-image attribution when `isSample`, 45° watermark at 7% opacity drawn last on every page).
  The image is re-rendered at original resolution by `renderAnnotatedCanvas` (shared with the PNG export).
  Never put the file name or any metadata in the PDF. Phrases from "Cari frasa lain" (cards after
  `reportCount`) are marked "(frasa tambahan)". Fonts: `src/assets/fonts/` Noto Sans Regular/Bold subsets
  with ≤ ≥ ↔ ≈ ≠ merged from Noto Sans Math (OFL, see `README.md` + `OFL.txt` there); a new character in
  PDF text must exist in these subsets. `pdfDocument.test.ts` extracts text with pdfjs-dist (devDependency).
- `ApiError.kind`: `network` (fetch failed, 502/503/504, or 5xx without our JSON body) vs `http` (backend `detail`).

## "Coba sendiri" (practice on `/analyze`)

- Input: upload + report as usual, or "Pakai contoh kasus" (`CasePicker`, random or by number) = a case-bank
  image + its whole report (one sentence per line). Case images are served as JPEG q90 when smaller than the
  stored PNG (`CaseBank.display_image`, ~3x smaller, still recognized by fingerprint; cached 1 day) and the
  next random case is prefetched (`src/lib/caseImages.ts`, in-memory, shared by prefetch and click).
  "Coba sendiri" checkbox next to "Analisis" (checked, the button reads "Mulai latihan"): `/api/ground`
  runs as usual, but while `usePractice().hiding` no model output is rendered (no boxes, heatmap, status,
  scores, v, side notes, verifier checkbox, phrase search or exports). The user clicks a sentence and draws
  <= 4 boxes on the zoomable viewer (`BoxDrawer` SVG layer in the image frame; "Geser" toggles drag = pan),
  or marks "Tidak ada (lewati)". "Periksa" sends the drawings + the /api/ground decisions back.
- Answer key: `/api/ground` returns `practice_case_id` (pixel fingerprint of the `load_image` image, 32x32,
  mean diff < 2/255 and aspect within 1 %, `backend/fingerprint.py`; never byte hashes) and never boxes. A
  sentence has GT when it equals (`backend/sentence_key.py`: lowercase, no punctuation, single spaces) a
  `pos` sentence of that case. Indonesian or edited sentences have no GT (no translation-based matching).
- `POST /api/practice/check` `{case_id|null, items: [{index, text, user_boxes, skipped, model: {e1, v2}}]}`:
  the browser sends the model decisions it got (normalized boxes) because uploads are never stored. Per item
  with GT: user vs radiologist (`match_score`, tepat/hampir/meleset; skipped = meleset 0) + model vs
  radiologist; without GT: user vs model only (tinggi/sedang/rendah, `vs_model`; skipped -> whether the model
  found something), UI always says "Model bisa salah, ini bukan kunci jawaban.". Formulas only in
  `backend/practice.py`; fixture `backend/tests/fixtures/practice_scores.json`. The verifier checkbox picks
  e1 or v2 for display. Summary counts tepat/hampir/meleset over GT sentences only.
- Bank: `tools/build_case_bank.py` (pandas/pyarrow, `tools/requirements.txt`; imports only `backend.grounding`,
  `backend.fingerprint`, `backend.sentence_key`): one case per test image = whole report (`sentences.parquet`
  order) + every `pos` sentence with boxes + fingerprint; picked through a primary `pos` sentence (1-2 boxes
  >= 0.5 %, <= 25 words, no generic/continuation), <= 2 per primary category, one case per image,
  >= 4 model-miss `pos` sentences, `--seed 0`; `--demo` images looked up by fingerprint and added when in the
  test split. Built on Modal by `tools/modal_case_bank.py` (CPU, `padchest-gr` read-only, writes locally),
  uploaded by hand to the Volume `/case_bank`. `GROUNDER_CASE_BANK_DIR` (default `case_bank/`; mock uses the
  synthetic `mock_case_bank()` unless set); missing bank = warning, `/api/practice/cases` 503, picker hidden.
- Code: `src/hooks/usePractice.ts` (state per analysis run), `src/components/practice/` (BoxDrawer,
  PracticeBoxes/BoxLegend, PracticeViewerLayer, PracticeSentenceCard, PracticePanel, CasePicker),
  `src/lib/practice.ts` (request items, texts, summary). Disclaimer "Demo riset untuk belajar, bukan untuk
  diagnosis klinis." always visible while practicing; PadChest-GR attribution with case-bank images, shown once
  (the practice panel while practicing, else the viewer status bar). Viewer hint via `XrayViewer` `hint`
  (`PRACTICE_DRAW_HINT` / `PRACTICE_REVIEW_HINT`; none without an image). After "Periksa" the image shows one
  sentence (the first checked by default; clicking the shown one again = all), each box labelled with its
  sentence number. The report panel `<aside>` is `relative` so sr-only labels cannot stretch the page. No
  storage of answers or scores. R/L markers via the shared `SideMarkers`; no side caption line under the image.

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
cd frontend; npm test                          # Vitest: unit (src/**/*.test.ts) + component (*.test.tsx)
```

Component/hook tests start with `// @vitest-environment jsdom` (others run in Node) and use `src/test/dom.ts`
(`setupDom()`: fake fetch with abort support, object URL spies, ResizeObserver stub) with Testing Library.
