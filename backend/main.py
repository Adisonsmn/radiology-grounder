"""Local entry point: `uvicorn backend.main:app --reload` (run from the repo root).

Environment variables:
  GROUNDER_MODE       mock (default) | model
  GROUNDER_MODEL_DIR  path to the save_pretrained folder (default: models/radiology_grounder_ft_tiny)
"""

import os
from pathlib import Path

from backend.api import build_app

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / "frontend" / "dist"
DEFAULT_MODEL_DIR = ROOT / "models" / "radiology_grounder_ft_tiny"


def create_engine():
    mode = os.getenv("GROUNDER_MODE", "mock").strip().lower()
    if mode == "mock":
        from backend.engine_mock import MockEngine

        return MockEngine()
    if mode == "model":
        from backend.engine import Engine

        return Engine(model_dir=os.getenv("GROUNDER_MODEL_DIR", str(DEFAULT_MODEL_DIR)))
    raise ValueError(f"Unknown GROUNDER_MODE={mode!r}; expected 'mock' or 'model'.")


app = build_app(create_engine(), static_dir=STATIC_DIR)
