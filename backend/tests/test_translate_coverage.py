"""Coverage of the Indonesian -> English dictionary on common chest X-ray report sentences.

Runs without the model: notebook TERM_MAP (fixture, == the model's term_map_id_en.json) +
backend/term_map_extra.json. A sentence passes when no Indonesian word survives translation,
checked with ID_HINT plus a list of common Indonesian report words. English input must stay unchanged.
"""

import re

import pytest

from backend.translate import (
    EXTRA_TERMS_PATH,
    ID_HINT,
    ID_HINT_EXTRA,
    NOTEBOOK_ID_HINT,
    Translator,
    load_term_file,
    merge_term_maps,
)
from backend.tests.test_engine import NOTEBOOK_TERMS

# Indonesian words that often appear in reports but are not in ID_HINT.
INDONESIAN_WORDS = set(
    """ada adalah akan atau bagian batas bayangan belum cukup dalam dari dengan di gambaran hanya ini itu
    jelas juga kedua kesan lapangan letak masih meningkat menebal membesar oleh sedikit sudah terlihat
    terpasang tinggi tumpul tajam licin yang intak tulang trakea torakal kostofrenikus apikal corakan
    bronkovaskular vena sentral subkutis pulmo""".split()
)

# Sentence -> expected English query.
TRANSLATED = {
    "Jantung dalam batas normal.": "heart within normal limits",
    "Sinus kostofrenikus kanan kiri tajam.": "bilateral costophrenic angles sharp",
    "Tampak kardiomegali.": "cardiomegaly",
    "Tidak tampak infiltrat.": "no infiltrate",
    "Tampak penebalan pleura apikal kanan.": "right apical pleural thickening",
    "Kesan: efusi pleura kiri.": "left pleural effusion",
    "Tampak efusi pleura kiri.": "left pleural effusion",
    "Tampak elongasi aorta.": "aortic elongation",
    "Cor tidak membesar.": "heart not enlarged",
    "Pulmo tidak tampak infiltrat.": "lung no infiltrate",
    "Tampak infiltrat di lapangan bawah paru kanan.": "infiltrate in right lower lung field",
    "Tampak konsolidasi di lobus kanan bawah.": "consolidation in right lower lobe",
    "Tampak atelektasis pada basal paru kiri.": "atelectasis in left lung base",
    "Tampak nodul di lapangan atas paru kiri.": "nodule in left upper lung field",
    "Tampak efusi pleura kanan minimal.": "right minimal pleural effusion",
    "Sudut kostofrenikus kiri tumpul.": "left costophrenic angle blunting",
    "Tampak kalsifikasi aorta.": "calcification aorta",
    "Tampak fraktur iga kanan.": "right rib fracture",
    "Hilus kanan tampak menebal.": "right hilum thickened",
    "Tampak terpasang kateter vena sentral.": "central venous catheter",
    "Tampak alat pacu jantung.": "pacemaker",
    "Tampak emfisema subkutis.": "subcutaneous emphysema",
    "Tampak pola interstisial di kedua paru.": "interstitial pattern in both lungs",
    "Tampak hiperinflasi kedua paru.": "hyperinflation both lungs",
    "Tidak tampak pneumotoraks.": "no pneumothorax",
    "Tampak massa di hilus kiri.": "mass in left hilum",
    "Diafragma kanan letak tinggi.": "right hemidiaphragm elevation",
    "Tampak bronkiektasis di lobus kiri bawah.": "bronchiectasis in left lower lobe",
    "Tampak skoliosis torakal.": "thoracic scoliosis",
    "Trakea tampak di tengah.": "trachea midline",
    "Tulang-tulang tampak intak.": "bones intact",
    # No word from the notebook's ID_HINT: translated only thanks to ID_HINT_EXTRA.
    "Kedua hemidiafragma licin.": "both hemidiaphragms smooth",
    "Trakea di tengah.": "trachea midline",
    "Tulang-tulang intak.": "bones intact",
    "Skoliosis torakal.": "thoracic scoliosis",
    "Corakan bronkovaskular meningkat.": "increased bronchovascular markings",
}

# English input must pass through untouched (translated == False), including the sentences used in
# the older tests. "sinus" is deliberately not a hint word because it is English too.
ENGLISH = [
    "Left pleural effusion.",
    "left pleural effusion",
    "Cardiomegaly.",
    "No pneumothorax.",
    "Mild cardiomegaly.",
    "Right lower lobe consolidation.",
    "Small left pleural effusion with bibasilar atelectasis.",
    "Normal heart size.",
    "Blunting of the left costophrenic sinus.",
    "Trachea is midline.",
    "Elevated right hemidiaphragm.",
    "Thoracic scoliosis.",
    "Increased bronchovascular markings.",
    "Central venous catheter in the superior vena cava.",
]


@pytest.fixture(scope="module")
def translator() -> Translator:
    terms = merge_term_maps(load_term_file(NOTEBOOK_TERMS), load_term_file(EXTRA_TERMS_PATH))
    return Translator(terms, use_mt=False)


def indonesian_leftovers(text: str) -> list[str]:
    words = re.findall(r"[a-z]+(?:-[a-z]+)*", text.lower())
    return sorted({w for w in words if ID_HINT.fullmatch(w) or w in INDONESIAN_WORDS or w.split("-")[0] in INDONESIAN_WORDS})


@pytest.mark.parametrize("sentence", list(TRANSLATED))
def test_no_indonesian_left(translator: Translator, sentence: str) -> None:
    query, translated = translator(sentence)
    assert translated
    assert indonesian_leftovers(query) == []
    assert query == TRANSLATED[sentence]


@pytest.mark.parametrize("sentence", ENGLISH)
def test_english_is_not_translated(translator: Translator, sentence: str) -> None:
    assert translator(sentence) == (sentence, False)


def test_notebook_hint_basal_also_matches_english(translator: Translator) -> None:
    # Pre-existing notebook behavior (not from ID_HINT_EXTRA): "basal" is in the notebook's ID_HINT and
    # is also English, so English text containing it is run through the dictionary.
    assert translator("Small left pleural effusion with basal atelectasis.") == (
        "small left pleural effusion with base atelectasis",
        True,
    )


def test_id_hint_extends_the_notebook_with_indonesian_words_only() -> None:
    notebook_words = NOTEBOOK_ID_HINT.pattern[3:-3].split("|")
    assert all(ID_HINT.fullmatch(w) for w in notebook_words)
    assert set(ID_HINT_EXTRA).isdisjoint(notebook_words)
    for english in ("normal", "di", "cor", "pulmo", "sinus", "trachea", "scoliosis", "midline"):
        assert not ID_HINT.fullmatch(english)


def test_enough_sentences() -> None:
    assert len(TRANSLATED) >= 30 and len(ENGLISH) >= 10
