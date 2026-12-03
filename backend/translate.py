"""Indonesian -> English query translation, ported from the training notebook.

Source: reference/radiology_grounder.ipynb, cell 10.1 (identical in radiology_grounder_lanjutan.ipynb).
SEV, REORDER, the notebook's ID_HINT (NOTEBOOK_ID_HINT) and the replacement loop in `to_english` are
copied as-is. Only differences:
- The term list is not hard-coded: it is `term_map_id_en.json` from the model folder (the notebook's
  TERM_MAP, exported with the model) merged with `backend/term_map_extra.json`.
- ID_HINT = the notebook's hint words + ID_HINT_EXTRA (typically Indonesian words only, see below).
- Optional machine-translation fallback (Helsinki-NLP/opus-mt-id-en), only when GROUNDER_MT=1.
"""

import json
import os
import re
import threading
from collections.abc import Callable, Iterable
from pathlib import Path

TermMap = list[tuple[str, str]]

EXTRA_TERMS_PATH = Path(__file__).with_name("term_map_extra.json")
MT_MODEL_ID = "Helsinki-NLP/opus-mt-id-en"

# --- copied from the notebook (cell 10.1) ---------------------------------------------------------
NOTEBOOK_ID_HINT = re.compile(r"\b(kiri|kanan|efusi|paru|jantung|tampak|terdapat|pada|dan|atas|bawah|ringan|sedang|tidak|lobus|basal|iga)\b", re.I)
SEV = r"(mild|minimal|moderate|severe|small|large|extensive)"
REORDER = [   # urutan Indonesia (temuan + atribut) → urutan Inggris (atribut + temuan)
    (r"\bfracture (rib|clavicle)\b", r"\1 fracture"),
    (r"\blobe (left|right) (upper|middle|lower)\b", r"\1 \2 lobe"),
    (r"\blobe (upper|middle|lower) (left|right)\b", r"\2 \1 lobe"),
    (r"\b(lung|base|apex|hilum|hemithorax|hemidiaphragm) (left|right)\b", r"\2 \1"),
    (r"\b(base|apex) (left|right) lung\b", r"\2 lung \1"),
    (r"\b(base|apex) lung\b", r"lung \1"),
    (r"^([a-z ]+?) " + SEV + r"\b", r"\2 \1"),
    (r"^([a-z ]+?) (left|right|bilateral)$", r"\2 \1"),
]
# --------------------------------------------------------------------------------------------------

# Deviation from the notebook: ID_HINT is extended. The notebook only translates text containing one of
# its 17 hint words, so common report sentences such as "Trakea di tengah." or "Skoliosis torakal." went
# to the model untranslated. Only words with a typically Indonesian spelling are added, never words
# that are also English (e.g. "normal", "di", "cor", "pulmo", "sinus"), so English input stays untouched.
ID_HINT_EXTRA = (
    "trakea", "hemidiafragma", "diafragma", "tulang", "intak", "skoliosis", "torakal", "corakan",
    "bronkovaskular", "meningkat", "licin", "kedua", "kesan", "tengah", "membesar", "menebal",
    "kostofrenikus", "dalam", "batas", "terpasang",
)
ID_HINT = re.compile(
    NOTEBOOK_ID_HINT.pattern.replace(r")\b", "|" + "|".join(ID_HINT_EXTRA) + r")\b"), re.I
)


def load_term_file(path: Path) -> TermMap:
    """Read a JSON list of [indonesian, english] pairs."""
    pairs = json.loads(Path(path).read_text(encoding="utf-8"))
    return [(str(idn), str(en)) for idn, en in pairs]


def merge_term_maps(model_terms: Iterable[tuple[str, str]], extra_terms: Iterable[tuple[str, str]]) -> TermMap:
    """One list: model terms win on duplicates, then sorted by the longest Indonesian term first.

    The sort is stable, like the notebook's `sorted(TERM_MAP, key=lambda x: -len(x[0]))`, so terms of
    equal length keep their order (model file first, then extras).
    """
    merged: dict[str, str] = {}
    for idn, en in [*model_terms, *extra_terms]:
        merged.setdefault(idn.lower(), en)
    return sorted(merged.items(), key=lambda x: -len(x[0]))


def to_english_with(text: str, term_map: TermMap) -> tuple[str, bool]:
    """The notebook's `to_english`, with the (already sorted) term list passed in."""
    t = str(text).strip()
    if not ID_HINT.search(t): return t, False
    s = " " + t.lower() + " "
    for idn, en in term_map:
        s = re.sub(rf"(?<![\w-]){re.escape(idn)}(?![\w-])", en, s)
    s = re.sub(r"\s+", " ", s).strip(" .,;")
    for pat, rep in REORDER: s = re.sub(pat, rep, s)
    return re.sub(r"\s+", " ", s).strip(), True


class Translator:
    """Dictionary translation with an optional, lazily loaded MT fallback."""

    def __init__(
        self,
        term_map: TermMap,
        use_mt: bool | None = None,
        mt: Callable[[str], str] | None = None,
    ) -> None:
        self.term_map = term_map
        self.use_mt = os.getenv("GROUNDER_MT", "0").strip() == "1" if use_mt is None else use_mt
        self._mt = mt
        self._mt_lock = threading.Lock()

    @classmethod
    def from_model_dir(cls, model_dir: str | Path, **kwargs) -> "Translator":
        model_terms = load_term_file(Path(model_dir) / "term_map_id_en.json")
        return cls(merge_term_maps(model_terms, load_term_file(EXTRA_TERMS_PATH)), **kwargs)

    def __call__(self, text: str) -> tuple[str, bool]:
        query, translated = to_english_with(text, self.term_map)
        # Fallback: the text looked Indonesian but some Indonesian words survived the dictionary.
        if self.use_mt and translated and ID_HINT.search(query):
            return self._machine_translate(str(text).strip()), True
        return query, translated

    def _machine_translate(self, text: str) -> str:
        with self._mt_lock:
            if self._mt is None:
                self._mt = _load_mt()
        return self._mt(text)


def _load_mt() -> Callable[[str], str]:
    # Needs `sentencepiece` and downloads the model on first use; only reached when GROUNDER_MT=1.
    from transformers import MarianMTModel, MarianTokenizer

    tokenizer = MarianTokenizer.from_pretrained(MT_MODEL_ID)
    model = MarianMTModel.from_pretrained(MT_MODEL_ID).eval()

    def translate(text: str) -> str:
        import torch

        with torch.no_grad():
            batch = tokenizer([text], return_tensors="pt", truncation=True)
            out = model.generate(**batch, max_new_tokens=64)
        return tokenizer.decode(out[0], skip_special_tokens=True).strip()

    return translate
