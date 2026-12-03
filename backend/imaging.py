"""In-memory image decoding shared by the engines. Nothing here touches the disk.

`load_image` returns pixel data only: an 8-bit grayscale PIL image with no metadata
attached. DICOM tags (patient name, IDs, dates, ...) are read only where needed to
interpret the pixels and are never returned, logged or put into error messages.
"""

import base64
from io import BytesIO

from PIL import Image, ImageOps, UnidentifiedImageError

# Guard against decompression bombs: a small file that expands to a huge pixel buffer.
MAX_PIXELS = 64_000_000  # e.g. 8000 x 8000


class ImageDecodeError(ValueError):
    """Raised when uploaded bytes cannot be decoded as an image."""


class DicomUnavailableError(RuntimeError):
    """Raised for a DICOM upload when pydicom (or numpy) is not installed on the server."""


def is_dicom(filename: str) -> bool:
    return filename.lower().endswith(".dcm")


def load_image(data: bytes, filename: str) -> Image.Image:
    """Decode an upload to an 8-bit grayscale ("L") image without any metadata.

    PNG/JPG: EXIF orientation is applied so the pixels match what the browser shows.
    DICOM: pixel_array -> modality LUT -> VOI LUT / windowing -> MONOCHROME1 inversion
    -> min-max normalization to 0..255.
    """
    if is_dicom(filename):
        return _load_dicom(data)
    return _load_raster(data)


def to_png_data_url(image: Image.Image) -> str:
    """Encode pixels as `data:image/png;base64,...` (used as the DICOM preview; nothing but pixels)."""
    buf = BytesIO()
    image.save(buf, format="PNG", optimize=False, compress_level=6)
    return "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode("ascii")


def _check_pixels(width: int, height: int) -> None:
    if width <= 0 or height <= 0 or width * height > MAX_PIXELS:
        raise ImageDecodeError("Image dimensions are out of range.")


def _load_raster(data: bytes) -> Image.Image:
    try:
        with Image.open(BytesIO(data)) as img:
            _check_pixels(*img.size)
            img = ImageOps.exif_transpose(img)
            gray = _to_gray8(img)
    except ImageDecodeError:
        raise
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise ImageDecodeError("Not a readable PNG/JPG image.") from exc
    # A fresh image carries no EXIF, ICC profile or text chunks.
    return Image.frombytes("L", gray.size, gray.tobytes())


def _to_gray8(img: Image.Image) -> Image.Image:
    if img.mode in ("I", "I;16", "I;16B", "I;16L", "F"):
        # 16-bit / float data: stretch to 0..255 instead of letting Pillow clip it.
        img = img.convert("F")
        lo, hi = img.getextrema()
        if hi <= lo:
            return Image.new("L", img.size, 0)
        # F -> L truncates, so add 0.5 to round like the DICOM path does.
        return img.point(lambda v: (v - lo) * 255.0 / (hi - lo) + 0.5).convert("L")
    if img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info):
        # Flatten transparency onto black before dropping the alpha channel.
        rgba = img.convert("RGBA")
        background = Image.new("RGBA", rgba.size, (0, 0, 0, 255))
        img = Image.alpha_composite(background, rgba)
    return img.convert("L")


def _load_dicom(data: bytes) -> Image.Image:
    try:
        import numpy as np
        import pydicom
        from pydicom.pixels import apply_modality_lut, apply_voi_lut
    except ImportError as exc:
        raise DicomUnavailableError("pydicom/numpy is not installed.") from exc

    # Error messages are generic on purpose: pydicom exceptions may quote tag values.
    try:
        ds = pydicom.dcmread(BytesIO(data), force=True)
        rows, cols = int(ds.Rows), int(ds.Columns)
        _check_pixels(cols, rows)
        arr = ds.pixel_array
        samples = int(ds.get("SamplesPerPixel", 1))
        frames = int(ds.get("NumberOfFrames", 1) or 1)
        if frames > 1:
            arr = arr[0]  # multi-frame: use the first frame
        if samples == 1:
            arr = apply_modality_lut(arr, ds)
            arr = apply_voi_lut(arr, ds)  # no-op when the file has no VOI LUT or window
            invert = str(ds.get("PhotometricInterpretation", "")).upper() == "MONOCHROME1"
        else:
            # Color DICOM (rare for CXR): pydicom returns RGB for most photometric types.
            arr = arr[..., :3].astype(np.float64) @ np.array([0.299, 0.587, 0.114])
            invert = False
        del ds
    except ImageDecodeError:
        raise
    except Exception:  # pydicom raises many different error types
        raise ImageDecodeError("Not a readable DICOM image.") from None

    arr = np.asarray(arr, dtype=np.float64)
    if arr.ndim != 2:
        raise ImageDecodeError("Unsupported DICOM pixel layout.")
    lo, hi = float(arr.min()), float(arr.max())
    if hi > lo:
        arr = (arr - lo) / (hi - lo)
    else:
        arr = np.zeros_like(arr)
    if invert:
        arr = 1.0 - arr
    pixels = np.clip(np.rint(arr * 255.0), 0, 255).astype(np.uint8)
    return Image.fromarray(pixels)  # 2-D uint8 -> mode "L"
