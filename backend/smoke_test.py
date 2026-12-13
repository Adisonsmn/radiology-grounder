"""Smoke test for the real model engine (no web server).

    python -m backend.smoke_test --image path\\to\\cxr.png --sentence "Efusi pleura kiri." --sentence "..."

Loads the model once, then runs every sentence twice: a warm-up pass and a measured pass.
Prints query_en, presence, found, box count, the first box and the latency per sentence,
plus model load time and peak process memory. Nothing is written to disk.
"""

import argparse
import sys
import time
from pathlib import Path

from backend.engine import Engine
from backend.grounding import checked_side, gate_side, scale_boxes, select_boxes
from backend.imaging import load_image


def peak_memory_mb() -> float | None:
    """Peak resident memory of this process in MB (Windows: peak working set)."""
    try:
        if sys.platform == "win32":
            import ctypes
            from ctypes import wintypes

            class Counters(ctypes.Structure):
                _fields_ = [
                    ("cb", wintypes.DWORD), ("PageFaultCount", wintypes.DWORD),
                    ("PeakWorkingSetSize", ctypes.c_size_t), ("WorkingSetSize", ctypes.c_size_t),
                    ("QuotaPeakPagedPoolUsage", ctypes.c_size_t), ("QuotaPagedPoolUsage", ctypes.c_size_t),
                    ("QuotaPeakNonPagedPoolUsage", ctypes.c_size_t), ("QuotaNonPagedPoolUsage", ctypes.c_size_t),
                    ("PagefileUsage", ctypes.c_size_t), ("PeakPagefileUsage", ctypes.c_size_t),
                ]

            kernel32 = ctypes.WinDLL("kernel32")
            psapi = ctypes.WinDLL("psapi")
            # Declare pointer-sized types, otherwise ctypes truncates the 64-bit process handle.
            kernel32.GetCurrentProcess.restype = wintypes.HANDLE
            psapi.GetProcessMemoryInfo.argtypes = [wintypes.HANDLE, ctypes.POINTER(Counters), wintypes.DWORD]
            psapi.GetProcessMemoryInfo.restype = wintypes.BOOL
            counters = Counters()
            counters.cb = ctypes.sizeof(Counters)
            if psapi.GetProcessMemoryInfo(kernel32.GetCurrentProcess(), ctypes.byref(counters), counters.cb):
                return counters.PeakWorkingSetSize / 2**20
            return None
        import resource

        peak = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss
        return peak / 2**20 if sys.platform == "darwin" else peak / 1024  # bytes on macOS, KB on Linux
    except Exception:
        return None


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--image", required=True, type=Path, help="PNG, JPG or DICOM file")
    parser.add_argument("--sentence", required=True, action="append", help="report sentence (repeatable)")
    parser.add_argument("--model-dir", default=None, help="default: GROUNDER_MODEL_DIR or models/radiology_grounder_ft_tiny")
    args = parser.parse_args()

    engine = Engine(args.model_dir)
    started = time.perf_counter()
    engine.load()
    print(f"model      : {engine.model_dir}")
    print(f"device     : {engine.device} | autocast bf16: {engine.use_autocast} | load {time.perf_counter() - started:.1f} s")
    thr = engine.thresholds
    print(f"thresholds : tau_p={thr['tau_p']:.4f} tau_b={thr['tau_b']} nms_iou={thr['nms_iou']} topk={thr['topk']}")
    print(f"gating     : {engine.gating or 'off'}")

    image = load_image(args.image.read_bytes(), args.image.name)
    width, height = image.size
    rgb = image.convert("RGB")
    print(f"image      : {args.image.name} {width}x{height}")

    for run in ("warm-up", "measured"):
        print(f"\n--- {run} ---")
        for i, sentence in enumerate(args.sentence, 1):
            t0 = time.perf_counter()
            query_en, translated = engine.translate(sentence)
            pred = engine.predict(rgb, query_en)
            if engine.gating is not None:  # same order as Engine.ground: gate, then select
                pred = gate_side(pred, query_en, **engine.gating)
            found, keep = select_boxes(pred["presence"], pred["scores"], thr["tau_p"], thr["tau_b"])
            boxes = scale_boxes(pred["boxes"][keep], width, height)
            ms = (time.perf_counter() - t0) * 1000
            first = f"{boxes[0]} score {float(pred['scores'][keep][0]):.3f}" if boxes else "-"
            print(f"[{i}] {sentence}")
            print(f"    query_en={query_en!r} (translated={translated}) presence={pred['presence']:.3f} "
                  f"found={found} boxes={len(boxes)} first={first} side_check={checked_side(query_en, engine.gating)} "
                  f"latency={ms:.0f} ms")

    peak = peak_memory_mb()
    print(f"\npeak memory: {peak:.0f} MB" if peak else "\npeak memory: n/a")


if __name__ == "__main__":
    main()
