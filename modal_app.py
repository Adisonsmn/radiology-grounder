"""Modal deployment: FastAPI app + built frontend on one T4 container.

Our weights are NOT in the image or in git: they live in the Modal Volume "radiology-grounder-model",
which holds only model files (Grounding DINO export + V2 verifier) and is mounted read-only. Never mount
the dataset volume ("padchest-gr") into the web container. The public BioViL / CXR-BERT base weights of
the verifier are baked into the image at build time (md5-checked, then loaded offline as a check), so the
container never reaches the hub at runtime (HF_HUB_OFFLINE=1).

    modal volume create radiology-grounder-model
    modal volume put radiology-grounder-model models/radiology_grounder_ft_tiny /radiology_grounder_ft_tiny
    modal volume put radiology-grounder-model models/verifier2_biovil/verifier2_biovil_ft.pt /verifier2_biovil/verifier2_biovil_ft.pt
    modal volume put radiology-grounder-model models/verifier2_biovil/verifier2_config.json /verifier2_biovil/verifier2_config.json
    modal volume put radiology-grounder-model case_bank /case_bank     # "Coba sendiri" (tools/modal_case_bank.py)

    cd frontend; npm run build; cd ..     # the image copies frontend/dist as built locally
    modal serve modal_app.py              # temporary URL, reloads on file changes
    modal deploy modal_app.py             # public URL

Only backend/ (without tests) and frontend/dist go into the image: never models/, reference/,
.env files or node_modules.
"""

from pathlib import Path

import modal

ROOT = Path(__file__).resolve().parent
DIST = ROOT / "frontend" / "dist"
VOLUME_NAME = "radiology-grounder-model"  # model only: never the dataset volume
MODEL_DIR = "/vol/radiology_grounder_ft_tiny"
VERIFIER_DIR = "/vol/verifier2_biovil"  # missing -> the app runs E1 only (reason in the container log)
CASE_BANK_DIR = "/vol/case_bank"  # "Coba sendiri" cases; missing -> its endpoints answer 503 (reason in the log)
BAKE_DIR = "/opt/biovil"  # backend/verifier.py, copied on its own for the build step below
STATIC_DIR = "/root/frontend/dist"

if modal.is_local() and not (DIST / "index.html").is_file():
    raise SystemExit("frontend/dist is missing: run `npm run build` in frontend/ before modal serve/deploy.")


def bake_biovil_base() -> None:
    """Image build step: BioViL image weights (revision v1.1, md5-checked) and CXR-BERT (hi-ml's
    CXR_BERT_COMMIT_TAG) into the image's Hugging Face cache, then load both with HF_HUB_OFFLINE=1 and
    every socket blocked. Any failure (download, md5, offline load) fails the build."""
    import os
    import subprocess
    import sys

    script = f"{BAKE_DIR}/verifier.py"
    subprocess.run([sys.executable, script, "--download"], check=True)
    subprocess.run([sys.executable, script, "--check-offline"], check=True, env={**os.environ, "HF_HUB_OFFLINE": "1"})


image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install_from_requirements(str(ROOT / "backend" / "requirements.txt"))
    # torch from PyPI = standard CUDA wheel on Linux; transformers==4.57.6, safetensors; verifier deps.
    .pip_install_from_requirements(str(ROOT / "backend" / "requirements-model.txt"))
    # V2 verifier library. --no-deps: its old pins would downgrade torch/transformers.
    .pip_install("hi-ml-multimodal==0.2.2", extra_options="--no-deps")
    # Rebuilt (base weights downloaded again) only when backend/verifier.py changes.
    .add_local_file(ROOT / "backend" / "verifier.py", f"{BAKE_DIR}/verifier.py", copy=True)
    .run_function(bake_biovil_base)
    .env(
        {
            "GROUNDER_MODE": "model",
            "GROUNDER_MODEL_DIR": MODEL_DIR,
            "GROUNDER_VERIFIER_DIR": VERIFIER_DIR,
            "HF_HUB_OFFLINE": "1",  # volume + baked HF cache only; never reach the hub at runtime
            "HF_HUB_DISABLE_TELEMETRY": "1",
        }
    )
    # The whole package (term_map_extra.json is not a .py file, so add_local_python_source would drop it).
    .add_local_dir(
        ROOT / "backend",
        "/root/backend",
        ignore=["tests", "tests/**", "**/__pycache__", "**/__pycache__/**", "**/*.pyc", "**/.env*"],
    )
    .add_local_dir(DIST, STATIC_DIR)
)

weights = modal.Volume.from_name(VOLUME_NAME).read_only()  # the app can never write to it
app = modal.App("radiology-grounder", image=image)


@app.cls(
    gpu="T4",
    volumes={"/vol": weights},
    scaledown_window=300,  # stay warm 5 min after the last request
    min_containers=0,  # scale to zero; set to 1 on demo day (see README)
    max_containers=1,  # one GPU, one copy of the weights
    timeout=120,
)
@modal.concurrent(max_inputs=8)  # /api/health keeps answering during a forward pass
class Web:
    @modal.enter()
    def load(self) -> None:
        # Load the weights once per container. The FastAPI lifespan calls Engine.load() again,
        # which is a no-op, so the model is never loaded twice.
        from backend.engine import Engine

        self.engine = Engine(model_dir=MODEL_DIR, verifier_dir=VERIFIER_DIR)
        self.engine.load()

    @modal.asgi_app()
    def web(self):
        from backend.api import build_app
        from backend.practice import load_case_bank

        # Same app as locally: 20 MB upload limit, in-memory uploads, Indonesian errors.
        return build_app(self.engine, static_dir=STATIC_DIR, case_bank=load_case_bank(CASE_BANK_DIR))
