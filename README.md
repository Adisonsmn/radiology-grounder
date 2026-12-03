# Radiology Report Grounder

Web app untuk *visual grounding* laporan radiologi: setiap kalimat laporan ditandai
lokasinya (bounding box) pada citra rontgen dada. Model: Grounding DINO yang di-fine-tune
(format Hugging Face `save_pretrained`).

Status saat ini: **kerangka proyek**, backend berjalan dalam **mode mock** (hasil contoh
yang konsisten, tanpa model).

## Struktur

```
backend/            FastAPI (api.py, schemas.py, engine_mock.py, engine.py, main.py)
backend/tests/      pytest
frontend/           Vite + React + TypeScript + Tailwind + shadcn/ui
models/             bobot model (di-.gitignore, JANGAN di-commit)
modal_app.py        stub deploy Modal
```

## Prasyarat (Windows 11, PowerShell)

- Python 3.11
- Node.js 20+ (diuji dengan Node 24)

## Menjalankan backend

Dari root repo:

```powershell
# Buat venv Python 3.11 (pilih salah satu)
py -3.11 -m venv .venv          # jika memakai Python launcher
uv venv --python 3.11 .venv     # jika memakai uv

.\.venv\Scripts\Activate.ps1
pip install -r backend\requirements.txt

# Jalankan API (mode mock adalah default)
uvicorn backend.main:app --reload
```

`requirements.txt` sudah memuat `pydicom` dan `numpy`, sehingga upload DICOM tanpa
kompresi langsung didukung (juga di mode mock dan di Modal).

**Opsional:** DICOM terkompresi (JPEG, JPEG-LS, JPEG 2000) butuh plugin dekoder pydicom.
Tanpa plugin ini, file seperti itu ditolak dengan galat 400.

```powershell
pip install pylibjpeg pylibjpeg-openjpeg
```

Cek: buka <http://localhost:8000/api/health> → `{"status":"ok","mode":"mock"}`.
Dokumentasi API: <http://localhost:8000/api/docs>.

Jika `Activate.ps1` diblokir, jalankan sekali:
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

Ganti mode lewat environment variable:

```powershell
$env:GROUNDER_MODE = "model"                         # default: mock
$env:GROUNDER_MODEL_DIR = "models\grounding-dino"    # folder save_pretrained
pip install -r backend\requirements-model.txt         # torch, transformers
```

(Mode `model` masih stub dan mengembalikan 501.)

## Menjalankan frontend (dev)

Di terminal kedua:

```powershell
cd frontend
npm install
npm run dev
```

Buka <http://localhost:5173>. Request `/api` di-proxy ke `http://localhost:8000`,
jadi backend harus berjalan.

Tombol "Kode" di Beranda memakai `VITE_REPO_URL` dan disembunyikan bila kosong:

```powershell
Copy-Item frontend\.env.example frontend\.env   # lalu sesuaikan isinya bila perlu
```

## Build produksi (disajikan FastAPI)

```powershell
cd frontend
npm run build      # menghasilkan frontend\dist
cd ..
uvicorn backend.main:app
```

Buka <http://localhost:8000/analyze>. FastAPI menyajikan `frontend/dist` dan mengarahkan
semua route non-`/api` ke `index.html` (SPA fallback).

## Test

```powershell
.\.venv\Scripts\Activate.ps1
pytest                     # backend

cd frontend
npm test                   # frontend (Vitest)
```

## Data & lisensi

**Bobot model dan data PadChest-GR tidak boleh di-commit.** Dataset PadChest-GR dari
BIMCV memiliki lisensi yang melarang redistribusi, dan bobot yang dilatih darinya
diperlakukan sama. Simpan bobot di `models/` dan data di `data/` (keduanya sudah di
`.gitignore`). Upload pengguna diproses di memori dan tidak pernah disimpan ke disk.
Dari file DICOM hanya data piksel yang dipakai; metadata (nama pasien, ID, tanggal) tidak
dikembalikan, dicatat, maupun disimpan. Untuk test hanya dipakai DICOM sintetis buatan pydicom.
