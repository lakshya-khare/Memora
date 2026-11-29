import os
from pathlib import Path

# Base Paths
BASE_DIR = Path(__file__).resolve().parent.parent.parent
DATA_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home()))) / "MEMORA"
DATA_DIR.mkdir(parents=True, exist_ok=True)

DB_PATH = DATA_DIR / "memora.db"
CACHE_DIR = DATA_DIR / "cache"
THUMBNAIL_DIR = CACHE_DIR / "thumbnails"
THUMBNAIL_DIR.mkdir(parents=True, exist_ok=True)

# Supported Media Extensions
SUPPORTED_IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".webp", ".heic", ".heif", ".avif", ".tiff", ".bmp", ".gif"}
SUPPORTED_VIDEO_EXTS = {".mp4", ".mov", ".m4v", ".mkv", ".avi", ".webm"}

# Performance & Settle Constants
SETTLE_DELAY_SECONDS = 2.0
THUMBNAIL_SMALL_SIZE = 320
THUMBNAIL_LARGE_SIZE = 1280
PIPELINE_VERSION = 2


def get_ort_providers() -> list[str]:
    """
    Hardware-adaptive ONNX Runtime execution providers:
    Prefers NVIDIA CUDA -> Windows DirectML GPU -> Multi-core CPU.
    """
    import onnxruntime as ort
    avail = set(ort.get_available_providers())
    preferred = ["CUDAExecutionProvider", "DmlExecutionProvider", "CPUExecutionProvider"]
    selected = [p for p in preferred if p in avail]
    return selected or ["CPUExecutionProvider"]
