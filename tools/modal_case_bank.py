"""Run tools/build_case_bank.py on Modal, next to the data, and download the bank to ./case_bank.

    modal run tools/modal_case_bank.py                       # summary only, writes nothing
    modal run tools/modal_case_bank.py --write --out case_bank
    ... --demo-dir <folder>   # demo images (*.png except *_GT.png) looked up by fingerprint, added if in test

A separate, temporary app: CPU only (no GPU), the dataset volume "padchest-gr" mounted READ-ONLY. It never
touches the web app or the "radiology-grounder-model" volume: uploading the bank there is a separate,
manual `modal volume put` after the summary has been checked.
"""

from pathlib import Path

import modal

ROOT = Path(__file__).resolve().parents[1]
DATA = "/data/padchest_gr"

image = (
    modal.Image.debian_slim(python_version="3.11")
    .pip_install_from_requirements(str(ROOT / "tools" / "requirements.txt"))
    .add_local_file(ROOT / "tools" / "build_case_bank.py", "/root/tools/build_case_bank.py")
    .add_local_file(ROOT / "backend" / "__init__.py", "/root/backend/__init__.py")
    .add_local_file(ROOT / "backend" / "grounding.py", "/root/backend/grounding.py")
    .add_local_file(ROOT / "backend" / "fingerprint.py", "/root/backend/fingerprint.py")
    .add_local_file(ROOT / "backend" / "sentence_key.py", "/root/backend/sentence_key.py")
    .add_local_file(ROOT / "models" / "radiology_grounder_ft_tiny" / "thresholds.json", "/root/thresholds.json")
)
data = modal.Volume.from_name("padchest-gr").read_only()
app = modal.App("radiology-grounder-case-bank", image=image)


@app.function(volumes={"/data": data}, cpu=2.0, memory=4096, timeout=1800)
def build(n: int, seed: int, min_miss: int, write: bool, demo: dict[str, bytes]) -> dict[str, bytes]:
    import json
    import sys
    import tempfile

    sys.path.insert(0, "/root/tools")
    import build_case_bank as b

    thresholds = json.loads(Path("/root/thresholds.json").read_text(encoding="utf-8"))
    tmp = Path(tempfile.mkdtemp())
    out = tmp / "case_bank"
    (tmp / "demo").mkdir()
    demo_paths = []
    for name, content in sorted(demo.items()):
        (tmp / "demo" / name).write_bytes(content)
        demo_paths.append(tmp / "demo" / name)
    work = Path(DATA) / "work"
    b.build(work, Path(DATA) / "images_1024.tar", out, thresholds, work / "preds" / "ft_tiny_test.pkl",
            n, seed, min_miss, demo_paths, summary_only=not write)
    return {f.name: f.read_bytes() for f in sorted(out.iterdir())} if write else {}


@app.local_entrypoint()
def main(n: int = 24, seed: int = 0, min_miss: int = 4, write: bool = False, out: str = "case_bank",
         demo_dir: str = ""):
    demo = {}
    if demo_dir:
        demo = {f.name: f.read_bytes() for f in sorted(Path(demo_dir).glob("*.png")) if not f.stem.endswith("_GT")}
        print(f"demo images: {', '.join(demo) or 'none'}")
    files = build.remote(n, seed, min_miss, write, demo)
    if not write:
        return
    target = Path(out)
    target.mkdir(parents=True, exist_ok=True)
    if any(target.iterdir()):
        raise SystemExit(f"{target} is not empty")
    for name, content in files.items():
        (target / name).write_bytes(content)
    size = sum(len(c) for c in files.values())
    print(f"wrote {len(files)} files ({size / 1e6:.1f} MB) to {target}")
