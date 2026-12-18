"""Local entry point: `uvicorn backend.main:app --reload` (run from the repo root).

Environment variables:
  GROUNDER_MODE           mock (default) | model
  GROUNDER_MODEL_DIR      path to the save_pretrained folder (default: models/radiology_grounder_ft_tiny)
  GROUNDER_CASE_BANK_DIR  "Coba sendiri" case bank (default: case_bank/ in model mode; the mock uses its
                          synthetic cases unless this is set)
"""

import os
from pathlib import Path

from backend.api import build_app
from backend.practice import load_case_bank

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / "frontend" / "dist"
DEFAULT_MODEL_DIR = ROOT / "models" / "radiology_grounder_ft_tiny"
DEFAULT_CASE_BANK_DIR = ROOT / "case_bank"


def create_engine():
    mode = os.getenv("GROUNDER_MODE", "mock").strip().lower()
    if mode == "mock":
        from backend.engine_mock import MockEngine

        return MockEngine()
    if mode == "model":
        from backend.engine import Engine

        return Engine(model_dir=os.getenv("GROUNDER_MODEL_DIR", str(DEFAULT_MODEL_DIR)))
    raise ValueError(f"Unknown GROUNDER_MODE={mode!r}; expected 'mock' or 'model'.")


def create_case_bank(engine):
    path = os.getenv("GROUNDER_CASE_BANK_DIR")
    if engine.mode == "mock" and not path:
        from backend.engine_mock import mock_case_bank

        return mock_case_bank()
    return load_case_bank(path or DEFAULT_CASE_BANK_DIR)


engine = create_engine()
app = build_app(engine, static_dir=STATIC_DIR, case_bank=create_case_bank(engine))
