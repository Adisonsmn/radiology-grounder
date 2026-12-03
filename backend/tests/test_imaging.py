"""load_image tests with synthetic images built in memory (no PadChest or other real data)."""

import json
import sys
from io import BytesIO

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from pydicom.dataset import Dataset, FileMetaDataset
from pydicom.uid import ExplicitVRLittleEndian, SecondaryCaptureImageStorage, generate_uid

from backend.api import MSG_BAD_IMAGE, MSG_NO_DICOM, build_app
from backend.engine_mock import MockEngine
from backend.imaging import DicomUnavailableError, ImageDecodeError, load_image

PATIENT_NAME = "Synthetic^Test"
PATIENT_ID = "SYNTH-0001"

# One row of 12-bit values, repeated: [0, 1000, 4000] around a 1000 +/- 200 window.
ROW = [0, 1000, 4000]


def make_dicom(
    pixels: np.ndarray,
    *,
    window: tuple[int, int] | None = None,
    photometric: str = "MONOCHROME2",
) -> bytes:
    """Build a minimal uncompressed DICOM file with fake patient data."""
    meta = FileMetaDataset()
    meta.MediaStorageSOPClassUID = SecondaryCaptureImageStorage
    meta.MediaStorageSOPInstanceUID = generate_uid()
    meta.TransferSyntaxUID = ExplicitVRLittleEndian

    ds = Dataset()
    ds.file_meta = meta
    ds.SOPClassUID = SecondaryCaptureImageStorage
    ds.SOPInstanceUID = meta.MediaStorageSOPInstanceUID
    ds.PatientName = PATIENT_NAME
    ds.PatientID = PATIENT_ID
    ds.PatientBirthDate = "19700101"
    ds.Modality = "DX"
    ds.Rows, ds.Columns = pixels.shape
    ds.SamplesPerPixel = 1
    ds.PhotometricInterpretation = photometric
    ds.BitsAllocated = 16
    ds.BitsStored = 12
    ds.HighBit = 11
    ds.PixelRepresentation = 0
    if window is not None:
        ds.WindowCenter, ds.WindowWidth = window
    ds.PixelData = pixels.astype(np.uint16).tobytes()

    buf = BytesIO()
    ds.save_as(buf, enforce_file_format=True)
    return buf.getvalue()


def pixels(img: Image.Image) -> list[int]:
    return np.asarray(img).ravel().tolist()


def gradient(rows: int = 4) -> np.ndarray:
    return np.tile(np.array(ROW, dtype=np.uint16), (rows, 1))


def test_dicom_is_decoded_to_8bit_grayscale() -> None:
    img = load_image(make_dicom(gradient(rows=5)), "scan.dcm")
    assert img.mode == "L"
    assert img.size == (3, 5)  # (width = Columns, height = Rows)
    # No window: plain min-max scaling of the raw values.
    assert pixels(img)[:3] == [0, round(1000 / 4000 * 255), 255]


def test_dicom_window_is_applied() -> None:
    img = load_image(make_dicom(gradient(), window=(1000, 400)), "scan.dcm")
    # 0 is below the window, 1000 is its center, 4000 is above it.
    assert pixels(img)[:3] == [0, 128, 255]


def test_dicom_monochrome1_is_inverted() -> None:
    img = load_image(make_dicom(gradient(), photometric="MONOCHROME1"), "scan.dcm")
    assert pixels(img)[:3] == [255, 255 - round(1000 / 4000 * 255), 0]


def test_dicom_metadata_is_not_returned() -> None:
    img = load_image(make_dicom(gradient()), "scan.dcm")
    assert type(img) is Image.Image  # plain image, not a wrapper around the dataset
    assert img.info == {}
    assert not img.getexif()
    dumped = repr(img.__dict__)
    assert PATIENT_NAME not in dumped and PATIENT_ID not in dumped


def test_invalid_dicom_raises_decode_error() -> None:
    with pytest.raises(ImageDecodeError):
        load_image(b"not a dicom file at all", "scan.dcm")


def test_missing_pydicom_raises(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(sys.modules, "pydicom", None)  # makes `import pydicom` fail
    with pytest.raises(DicomUnavailableError):
        load_image(make_dicom(gradient()), "scan.dcm")


def test_png_metadata_is_dropped() -> None:
    from PIL import PngImagePlugin

    text = PngImagePlugin.PngInfo()
    text.add_text("Comment", PATIENT_NAME)
    buf = BytesIO()
    Image.new("RGB", (8, 6), (40, 80, 120)).save(buf, format="PNG", pnginfo=text)

    img = load_image(buf.getvalue(), "cxr.png")
    assert img.mode == "L" and img.size == (8, 6)
    assert img.info == {}


def test_16bit_png_is_stretched_not_clipped() -> None:
    buf = BytesIO()
    Image.fromarray(np.array([[0, 30000, 60000]], dtype=np.uint16)).save(buf, format="PNG")
    img = load_image(buf.getvalue(), "cxr.png")
    assert pixels(img) == [0, 128, 255]


# --- API ---------------------------------------------------------------------------------


@pytest.fixture
def client() -> TestClient:
    return TestClient(build_app(MockEngine(delay_s=0), static_dir=None))


def post_dicom(client: TestClient, data: bytes):
    return client.post(
        "/api/ground",
        files={"image": ("scan.dcm", data, "application/dicom")},
        data={"sentences": json.dumps(["Kardiomegali ringan."])},
    )


def test_api_accepts_dicom_without_leaking_metadata(client: TestClient) -> None:
    resp = post_dicom(client, make_dicom(gradient(rows=7), window=(1000, 400)))
    assert resp.status_code == 200, resp.text
    assert resp.json()["image"]["width"] == 3 and resp.json()["image"]["height"] == 7
    assert PATIENT_NAME not in resp.text and PATIENT_ID not in resp.text


def test_api_rejects_broken_dicom(client: TestClient) -> None:
    resp = post_dicom(client, b"broken")
    assert resp.status_code == 400
    assert resp.json() == {"detail": MSG_BAD_IMAGE}


def test_api_explains_missing_pydicom(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(sys.modules, "pydicom", None)
    resp = post_dicom(client, make_dicom(gradient()))
    assert resp.status_code == 400
    assert resp.json() == {"detail": MSG_NO_DICOM}
