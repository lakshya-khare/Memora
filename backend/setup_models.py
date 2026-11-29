"""
First-run AI model downloader for MEMORA.
Downloads Google SigLIP (768-dim) and InsightFace Buffalo_L (SCRFD-10G + ArcFace-R50)
ONNX models into backend/app/models/ if they are not already present.
"""

import tempfile
import urllib.request
import zipfile
from pathlib import Path
from typing import Callable, Optional

MODELS_DIR = Path(__file__).resolve().parent / "app" / "models"

SIGLIP_VISION_URL = "https://huggingface.co/Xenova/siglip-base-patch16-224/resolve/main/onnx/vision_model.onnx"
SIGLIP_TEXT_URL = "https://huggingface.co/Xenova/siglip-base-patch16-224/resolve/main/onnx/text_model.onnx"
BUFFALO_L_URL = "https://github.com/deepinsight/insightface/releases/download/v0.7/buffalo_l.zip"

REQUIRED_MODELS = (
    "siglip_vision.onnx",
    "siglip_text.onnx",
    "scrfd_10g.onnx",
    "arcface_r50.onnx",
)


def missing_models() -> list[str]:
    return [name for name in REQUIRED_MODELS if not (MODELS_DIR / name).exists()]


def _download_file(
    url: str,
    dest: Path,
    label: str,
    on_progress: Optional[Callable[[str, int], None]] = None,
) -> None:
    tmp_path = dest.with_suffix(dest.suffix + ".part")
    req = urllib.request.Request(url, headers={"User-Agent": "MemoraSetup/1.0"})
    with urllib.request.urlopen(req, timeout=60) as resp:
        total = int(resp.headers.get("Content-Length") or 0)
        downloaded = 0
        last_pct = -1
        with open(tmp_path, "wb") as out:
            while True:
                chunk = resp.read(1024 * 256)
                if not chunk:
                    break
                out.write(chunk)
                downloaded += len(chunk)
                if total > 0:
                    pct = int(downloaded * 100 / total)
                    if pct != last_pct:
                        last_pct = pct
                        if on_progress:
                            on_progress(label, pct)
                        else:
                            print(f"\r[Setup] Downloading {label}: {pct}%", end="", flush=True)
    if not on_progress:
        print()
    tmp_path.replace(dest)


def ensure_models(on_progress: Optional[Callable[[str, int], None]] = None) -> list[str]:
    """Download any missing ONNX models into backend/app/models/. Returns list of installed files."""
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    missing = missing_models()
    if not missing:
        return []

    installed: list[str] = []

    if "siglip_vision.onnx" in missing:
        _download_file(SIGLIP_VISION_URL, MODELS_DIR / "siglip_vision.onnx", "SigLIP Vision (355 MB)", on_progress)
        installed.append("siglip_vision.onnx")

    if "siglip_text.onnx" in missing:
        _download_file(SIGLIP_TEXT_URL, MODELS_DIR / "siglip_text.onnx", "SigLIP Text (421 MB)", on_progress)
        installed.append("siglip_text.onnx")

    if "scrfd_10g.onnx" in missing or "arcface_r50.onnx" in missing:
        with tempfile.TemporaryDirectory() as tmpdir:
            zip_path = Path(tmpdir) / "buffalo_l.zip"
            _download_file(BUFFALO_L_URL, zip_path, "InsightFace Buffalo_L (288 MB)", on_progress)
            with zipfile.ZipFile(zip_path, "r") as zf:
                for member in zf.namelist():
                    fname = Path(member).name
                    if fname == "det_10g.onnx" and "scrfd_10g.onnx" in missing:
                        with zf.open(member) as src, open(MODELS_DIR / "scrfd_10g.onnx", "wb") as dst:
                            dst.write(src.read())
                        installed.append("scrfd_10g.onnx")
                    elif fname == "w600k_r50.onnx" and "arcface_r50.onnx" in missing:
                        with zf.open(member) as src, open(MODELS_DIR / "arcface_r50.onnx", "wb") as dst:
                            dst.write(src.read())
                        installed.append("arcface_r50.onnx")

    return installed


if __name__ == "__main__":
    miss = missing_models()
    if not miss:
        print("[Setup] All AI models are already installed.")
    else:
        print(f"[Setup] Installing missing AI models: {', '.join(miss)}")
        done = ensure_models()
        print(f"[Setup] Finished installing: {', '.join(done)}")
