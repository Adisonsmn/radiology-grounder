"""Sentence key for matching a report sentence to a case-bank finding (stdlib only; shared with
tools/build_case_bank.py). Exact match after normalization: no translation, no fuzzy matching."""

import re
import unicodedata


def normalize_sentence(text: str) -> str:
    """Lowercase, punctuation removed, whitespace collapsed: "Aortic  elongation." == "aortic elongation"."""
    t = unicodedata.normalize("NFKC", text).lower()
    t = re.sub(r"[^\w\s]|_", " ", t)
    return " ".join(t.split())
