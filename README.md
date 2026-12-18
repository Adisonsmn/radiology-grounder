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
modal_app.py        deploy ke Modal (GPU T4)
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
   pip install torch==2.16.0 torchvision --index-url https://download.pytorch.org/whl/cpu
   pip install -r backend\requirements-model.txt     # transformers==4.57.6, safetensors, dependensi verifier
   pip install --no-deps hi-ml-multimodal==0.2.2      # WAJIB --no-deps: pin lamanya menurunkan torch/transformers
   ```

   Opsional, verifier V2 (BioViL fine-tune): salin `verifier2_biovil_ft.pt` dan `verifier2_config.json`
   ke `models\verifier2_biovil\` (gitignored). Bobot dasar BioViL (±100 MB) dan CXR-BERT (±440 MB)
   diunduh dari Hugging Face saat start pertama ke cache HF (`python -m backend.verifier --download`
   untuk mengunduhnya lebih dulu). Tanpa kedua file itu, atau bila gagal dimuat, app tetap jalan
   dengan E1 saja dan alasannya ditulis di log.

3. Jalankan:

   ```powershell
   $env:GROUNDER_MODE = "model"
   $env:GROUNDER_MODEL_DIR = "models\radiology_grounder_ft_tiny"   # opsional, ini default-nya
   uvicorn backend.main:app
   ```

Model dimuat sekali saat startup. Variabel lain:

| Variabel | Default | Arti |
|---|---|---|
| `GROUNDER_VERIFIER_DIR` | `models\verifier2_biovil` | folder verifier V2 (`verifier2_biovil_ft.pt`, `verifier2_config.json`) |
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

## Deploy (Modal)

Backend + frontend berjalan di satu container GPU T4. Bobot model kita **tidak** masuk image
maupun git: disimpan di Modal Volume `radiology-grounder-model`, yang **hanya** berisi file
model (export Grounding DINO + verifier V2) dan di-mount read-only. Volume dataset (`padchest-gr`)
tidak pernah di-mount ke container web. Image berisi `backend/` (tanpa test), `frontend/dist`, dan
bobot dasar publik BioViL/CXR-BERT yang diunduh saat build (md5 dicek, lalu diuji termuat dengan
`HF_HUB_OFFLINE=1` tanpa jaringan; gagal = build gagal), jadi container tidak pernah menghubungi
Hugging Face saat berjalan.

Sekali saja (butuh `pip install modal` lalu `modal setup`):

```powershell
modal volume create radiology-grounder-model
modal volume put radiology-grounder-model models/radiology_grounder_ft_tiny /radiology_grounder_ft_tiny
modal volume ls radiology-grounder-model /radiology_grounder_ft_tiny     # harus 10 file
# verifier V2 (opsional; tanpa ini app berjalan dengan E1 saja)
modal volume put radiology-grounder-model models/verifier2_biovil/verifier2_biovil_ft.pt /verifier2_biovil/verifier2_biovil_ft.pt
modal volume put radiology-grounder-model models/verifier2_biovil/verifier2_config.json /verifier2_biovil/verifier2_config.json
modal volume ls radiology-grounder-model /verifier2_biovil              # harus 2 file
# bank kasus "Coba sendiri" (opsional; tanpa ini tombol "Pakai contoh kasus" tidak muncul)
modal volume put radiology-grounder-model case_bank /case_bank
modal volume ls radiology-grounder-model /case_bank                     # cases.json + case_XX.png
```

Bank kasus dibuat sekali di Modal dari volume dataset (read-only, CPU saja, container web tidak
disentuh); hasilnya diunduh ke `case_bank/` lokal (di-.gitignore) dan ringkasannya dicetak:

```powershell
modal run tools/modal_case_bank.py                       # ringkasan saja
modal run tools/modal_case_bank.py --write --out case_bank --demo-dir ..\datatest-demo\drive-download-20261203T162415Z-1-001
```

Setiap kali deploy, build frontend dulu (image menyalin `frontend\dist` hasil build lokal):

```powershell
cd frontend; npm run build; cd ..
modal serve modal_app.py      # uji: URL sementara, berhenti saat Ctrl+C
modal deploy modal_app.py     # URL publik permanen
```

Pengaturan di `modal_app.py`: `gpu="T4"`, `scaledown_window=300` (container mati 5 menit
setelah request terakhir), `min_containers=0` (tidak ada biaya saat sepi; request pertama
setelah container mati menunggu cold start), `max_containers=1`, `timeout=120`, dan
`@modal.concurrent(max_inputs=8)` supaya `/api/health` tetap menjawab saat model bekerja
(engine tetap menjalankan satu forward pass sekaligus).

Hasil ukur di T4 (Desember 2026): cold start ±12–17 detik sampai `/api/health` menjawab, dan
request pertama sesudahnya ±2 detik. Setelah itu sekitar 0,5 detik per kalimat di server
(+ ±0,4 detik jaringan). Biaya T4 di Modal ±US$0,59 per jam selama container menyala,
belum termasuk CPU/RAM yang jauh lebih kecil.

**Hari demo:** supaya tidak ada cold start, ubah `min_containers=0` menjadi
`min_containers=1` di `modal_app.py`, lalu `modal deploy modal_app.py`. Satu T4 akan
menyala terus dan **ditagih per jam** walau tidak dipakai. Setelah demo kembalikan ke
`min_containers=0` dan deploy ulang. Untuk mematikan aplikasi sepenuhnya:
`modal app stop radiology-grounder`.

## Coba sendiri (di halaman Analisis)

Centang **Coba sendiri** di samping tombol Analisis: hasil model disembunyikan, Anda menandai sendiri
area tiap kalimat (maks. 4 kotak, atau "Tidak ada"), lalu **Periksa**. Untuk gambar dari bank kasus
(PadChest-GR split test, termasuk lewat **Pakai contoh kasus**) kalimat yang sama persis dengan laporan
aslinya dinilai terhadap kotak radiolog; kalimat lain hanya dibandingkan dengan model (bukan kunci
jawaban). Lokal: mode mock memakai 3 kasus sintetis; mode model memakai `case_bank/` (atau
`GROUNDER_CASE_BANK_DIR`).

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
