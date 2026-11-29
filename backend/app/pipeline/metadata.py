import os
import hashlib
import xxhash
from datetime import datetime
from pathlib import Path
from typing import Optional, Dict, Any, Tuple
from PIL import Image, ImageOps, ExifTags
import exifread
from backend.app.core.config import THUMBNAIL_DIR, THUMBNAIL_SMALL_SIZE, THUMBNAIL_LARGE_SIZE, SUPPORTED_VIDEO_EXTS

def compute_hashes(file_path: Path) -> Tuple[str, str]:
    """Compute xxHash (fast chunk) and SHA-256 for stable content addressing."""
    xx = xxhash.xxh64()
    sha = hashlib.sha256()
    with open(file_path, "rb") as f:
        while chunk := f.read(65536):
            xx.update(chunk)
            sha.update(chunk)
    return xx.hexdigest(), sha.hexdigest()

def _convert_gps_to_degrees(value) -> Optional[float]:
    """Helper to convert EXIF GPS coordinates (degrees, minutes, seconds) to decimal float."""
    try:
        d = float(value.values[0].num) / float(value.values[0].den)
        m = float(value.values[1].num) / float(value.values[1].den)
        s = float(value.values[2].num) / float(value.values[2].den)
        return d + (m / 60.0) + (s / 3600.0)
    except Exception:
        return None

def extract_exif(file_path: Path) -> Dict[str, Any]:
    """Extract full camera parameters, timestamps, and GPS from EXIF."""
    metadata = {
        "taken_at": None,
        "year": None,
        "month": None,
        "day": None,
        "camera_make": None,
        "camera_model": None,
        "iso": None,
        "focal_length": None,
        "f_number": None,
        "exposure_time": None,
        "lat": None,
        "lon": None,
    }

    try:
        with open(file_path, "rb") as f:
            tags = exifread.process_file(f, details=False)

        # Date & Time
        date_tag = tags.get("EXIF DateTimeOriginal") or tags.get("Image DateTime")
        if date_tag:
            try:
                dt_str = str(date_tag).strip()
                dt = datetime.strptime(dt_str, "%Y:%m:%d %H:%M:%S")
                metadata["taken_at"] = dt.isoformat()
                metadata["year"] = dt.year
                metadata["month"] = dt.month
                metadata["day"] = dt.day
            except Exception:
                pass

        # Camera
        if "Image Make" in tags:
            metadata["camera_make"] = str(tags["Image Make"]).strip()
        if "Image Model" in tags:
            metadata["camera_model"] = str(tags["Image Model"]).strip()

        # Shot Specs
        if "EXIF ISOSpeedRatings" in tags:
            try:
                metadata["iso"] = int(str(tags["EXIF ISOSpeedRatings"]).strip())
            except Exception:
                pass

        if "EXIF FocalLength" in tags:
            try:
                val = tags["EXIF FocalLength"].values[0]
                metadata["focal_length"] = round(float(val.num) / float(val.den), 1)
            except Exception:
                pass

        if "EXIF FNumber" in tags:
            try:
                val = tags["EXIF FNumber"].values[0]
                metadata["f_number"] = round(float(val.num) / float(val.den), 1)
            except Exception:
                pass

        if "EXIF ExposureTime" in tags:
            metadata["exposure_time"] = str(tags["EXIF ExposureTime"]).strip()

        # GPS Coordinates
        gps_lat = tags.get("GPS GPSLatitude")
        gps_lat_ref = tags.get("GPS GPSLatitudeRef")
        gps_lon = tags.get("GPS GPSLongitude")
        gps_lon_ref = tags.get("GPS GPSLongitudeRef")

        if gps_lat and gps_lat_ref and gps_lon and gps_lon_ref:
            lat = _convert_gps_to_degrees(gps_lat)
            lon = _convert_gps_to_degrees(gps_lon)
            if lat is not None and str(gps_lat_ref).strip() == "S":
                lat = -lat
            if lon is not None and str(gps_lon_ref).strip() == "W":
                lon = -lon
            metadata["lat"] = lat
            metadata["lon"] = lon

    except Exception:
        pass

    # Fallback timestamp from file system if no EXIF date
    if not metadata["taken_at"]:
        stat = file_path.stat()
        dt = datetime.fromtimestamp(stat.st_mtime)
        metadata["taken_at"] = dt.isoformat()
        metadata["year"] = dt.year
        metadata["month"] = dt.month
        metadata["day"] = dt.day

    return metadata

def generate_thumbnails(file_path: Path, asset_id: str) -> Tuple[int, int]:
    """Generates 320px square thumbnail and 1280px full preview in WebP format."""
    small_path = THUMBNAIL_DIR / f"{asset_id}_small.webp"
    large_path = THUMBNAIL_DIR / f"{asset_id}_large.webp"

    with Image.open(file_path) as img:
        # Correct orientation using EXIF
        img = ImageOps.exif_transpose(img)
        width, height = img.size

        # Convert to RGB if necessary (e.g. RGBA or CMYK)
        if img.mode not in ("RGB", "L"):
            img = img.convert("RGB")

        # 1. Large Preview (Max 1280px)
        if not large_path.exists():
            large_img = img.copy()
            large_img.thumbnail((THUMBNAIL_LARGE_SIZE, THUMBNAIL_LARGE_SIZE), Image.Resampling.LANCZOS)
            large_img.save(large_path, "WEBP", quality=85)

        # 2. Small Crop Thumbnail (320x320)
        if not small_path.exists():
            small_img = ImageOps.fit(img, (THUMBNAIL_SMALL_SIZE, THUMBNAIL_SMALL_SIZE), Image.Resampling.LANCZOS)
            small_img.save(small_path, "WEBP", quality=80)

        return width, height

def generate_video_thumbnails(file_path: Path, asset_id: str) -> Tuple[int, int, Optional[float]]:
    """Extracts a representative video keyframe using PyAV and saves 320px + 1280px WebP thumbnails."""
    small_path = THUMBNAIL_DIR / f"{asset_id}_small.webp"
    large_path = THUMBNAIL_DIR / f"{asset_id}_large.webp"
    width, height, duration = 0, 0, None
    try:
        import av
        with av.open(str(file_path)) as container:
            if container.duration:
                duration = round(float(container.duration) / 1_000_000.0, 1)
            stream = container.streams.video[0]
            width = stream.width or 0
            height = stream.height or 0
            # Seek ~1s in if longer than 2s to skip black intro frames
            if duration and duration > 2.0:
                try:
                    container.seek(1_000_000, stream=stream)
                except Exception:
                    pass
            for frame in container.decode(video=0):
                img = frame.to_image()
                if img.mode not in ("RGB", "L"):
                    img = img.convert("RGB")
                width, height = img.size
                if not large_path.exists():
                    large_img = img.copy()
                    large_img.thumbnail((THUMBNAIL_LARGE_SIZE, THUMBNAIL_LARGE_SIZE), Image.Resampling.LANCZOS)
                    large_img.save(large_path, "WEBP", quality=85)
                if not small_path.exists():
                    small_img = ImageOps.fit(img, (THUMBNAIL_SMALL_SIZE, THUMBNAIL_SMALL_SIZE), Image.Resampling.LANCZOS)
                    small_img.save(small_path, "WEBP", quality=80)
                break
    except Exception as e:
        print(f"[VideoThumb] Error on {file_path.name}: {e}")
    return width, height, duration


def process_file_metadata(file_path: Path) -> Dict[str, Any]:
    """Complete ingestion pipeline for an individual image or video file."""
    fast_hash, sha_hash = compute_hashes(file_path)
    asset_id = sha_hash[:16]  # 16-character content ID
    ext = file_path.suffix.lower()
    is_video = ext in SUPPORTED_VIDEO_EXTS

    exif = extract_exif(file_path)
    duration = None
    if is_video:
        width, height, duration = generate_video_thumbnails(file_path, asset_id)
    else:
        width, height = generate_thumbnails(file_path, asset_id)
    media_type = "video" if is_video else "photo"

    return {
        "id": asset_id,
        "content_hash": sha_hash,
        "mime_type": f"{'video' if is_video else 'image'}/{ext.lstrip('.')}",
        "media_type": media_type,
        "width": width,
        "height": height,
        "duration": duration,
        "taken_at": exif["taken_at"],
        "year": exif["year"],
        "month": exif["month"],
        "day": exif["day"],
        "camera_make": exif["camera_make"],
        "camera_model": exif["camera_model"],
        "iso": exif["iso"],
        "focal_length": exif["focal_length"],
        "f_number": exif["f_number"],
        "exposure_time": exif["exposure_time"],
        "lat": exif["lat"],
        "lon": exif["lon"],
        "file_size": file_path.stat().st_size,
        "mtime": file_path.stat().st_mtime,
        "path": str(file_path.resolve())
    }
