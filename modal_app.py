"""Modal deployment: FastAPI app + built frontend on one T4 container.

Weights are NOT in the image or in git: they live in the Modal Volume "radiology-grounder-model",
which holds only the exported model and is mounted read-only. Never mount the dataset volume
("padchest-gr") into the web container.

    modal volume create radiology-grounder-model
    modal volume put radiology-grounder-model models/radiology_grounder_ft_tiny /radiology_grounder_ft_tiny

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
STATIC_DIR = "/root/frontend/dist"

if modal.is_local() and not (DIST / "index.html").is_file():
    raise SystemExit("frontend/dist is missing: run `npm run build` in frontend/ before modal serve/deploy.")

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install_from_requirements(str(ROOT / "backend" / "requirements.txt"))
    # torch from PyPI = standard CUDA wheel on Linux; transformers==4.57.6, safetensors.
    .pip_install_from_requirements(str(ROOT / "backend" / "requirements-model.txt"))
    .env(
        {
            "GROUNDER_MODE": "model",
            "GROUNDER_MODEL_DIR": MODEL_DIR,
            "HF_HUB_OFFLINE": "1",  # everything loads from the volume; never reach the hub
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

        self.engine = Engine(model_dir=MODEL_DIR)
        self.engine.load()

    @modal.asgi_app()
    def web(self):
        from backend.api import build_app

        # Same app as locally: 20 MB upload limit, in-memory uploads, Indonesian errors.
        return build_app(self.engine, static_dir=STATIC_DIR)
