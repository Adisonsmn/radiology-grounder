"""In-memory image helpers shared by the engines. Nothing here touches the disk."""

from io import BytesIO

from PIL import Image, UnidentifiedImageError


class ImageDecodeError(ValueError):
    """Raised when uploaded bytes cannot be decoded as an image."""


def is_dicom(filename: str) -> bool:
    return filename.lower().endswith(".dcm")


def read_image_size(data: bytes, filename: str) -> tuple[int, int]:
    """Return (width, height) of the original image without decoding all pixels."""
    if is_dicom(filename):
        return _read_dicom_size(data)
    try:
        with Image.open(BytesIO(data)) as img:
            return img.size
    except (UnidentifiedImageError, OSError) as exc:
        raise ImageDecodeError(str(exc)) from exc


def _read_dicom_size(data: bytes) -> tuple[int, int]:
    # pydicom lives in requirements-model.txt; it is optional in mock mode.
    try:
        import pydicom
    except ImportError:
        # Mock fallback: assume a typical chest X-ray resolution.
        return (2048, 2048)
    try:
        ds = pydicom.dcmread(BytesIO(data), stop_before_pixels=True, force=True)
        return int(ds.Columns), int(ds.Rows)
    except Exception as exc:  # pydicom raises many different error types
        raise ImageDecodeError(str(exc)) from exc
