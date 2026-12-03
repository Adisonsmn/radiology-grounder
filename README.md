# Radiology Report Grounder

Web app untuk *visual grounding* laporan radiologi: setiap kalimat laporan ditandai
lokasinya (bounding box) pada citra rontgen dada. Model: Grounding DINO yang di-fine-tune
(format Hugging Face `save_pretrained`).

Backend punya dua mode: **mock** (default, hasil contoh yang konsisten tanpa model) dan
**model** (Grounding DINO fine-tune dari `models/`, lihat "Mode model" di bawah).

## Struktur

```
backend/            FastAPI (api.py, schemas.py, engine_mock.py, engine.py, translate.py, main.py)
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

### Mode model (Grounding DINO fine-tune)

1. Ekstrak export model ke `models\` sehingga ada `models\radiology_grounder_ft_tiny\config.json`,
   `model.safetensors`, `thresholds.json`, `term_map_id_en.json`, `model_info.json`, dst. (10 file).
   Folder `models/` di-.gitignore: bobot tidak pernah masuk git.
2. Pasang dependensi model. Untuk laptop tanpa GPU pakai wheel CPU (unduhan lebih kecil):

   ```powershell
   pip install torch --index-url https://download.pytorch.org/whl/cpu
   pip install -r backend\requirements-model.txt     # transformers==4.57.6, safetensors
   ```

3. Jalankan:

   ```powershell
   $env:GROUNDER_MODE = "model"
   $env:GROUNDER_MODEL_DIR = "models\radiology_grounder_ft_tiny"   # opsional, ini default-nya
   uvicorn backend.main:app
   ```

Model dimuat sekali saat startup. Variabel lain:

| Variabel | Default | Arti |
|---|---|---|
| `GROUNDER_FP16` | `1` | `0` mematikan autocast bfloat16 (autocast hanya dipakai di CUDA; CPU selalu fp32) |
| `GROUNDER_MT` | `0` | `1` mengaktifkan fallback terjemahan mesin `Helsinki-NLP/opus-mt-id-en` bila kamus tidak cukup (perlu `pip install sentencepiece`, model diunduh saat pertama dipakai) |

Uji cepat tanpa server (gambar dan kalimat bebas, tiap kalimat dijalankan 2x: warm-up + ukur):

```powershell
python -m backend.smoke_test --image path\ke\cxr.png --sentence "Terdapat efusi pleura kiri." --sentence "Tidak tampak pneumotoraks."
```

Di CPU laptop (Intel i5-8265U) satu kalimat butuh sekitar 25–30 detik, karena setiap kalimat
menjalankan model penuh pada gambar 800 × ~1000 piksel. Untuk penggunaan nyata pakai GPU (Modal).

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
