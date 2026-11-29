import os
import json
import threading
from pathlib import Path
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from pydantic import BaseModel

from backend.app.core.config import THUMBNAIL_DIR, DATA_DIR, DB_PATH, get_ort_providers
from backend.app.core.db import get_db, get_settings, save_settings
from backend.app.services.watcher import LibraryWatcherService
from backend.app.pipeline.models import ai_engine
import numpy as np


def _dir_size_mb(path: Path) -> float:
    if not path.exists():
        return 0.0
    total = sum(f.stat().st_size for f in path.rglob("*") if f.is_file())
    return round(total / (1024 * 1024), 1)

def _clean_asset(row) -> dict:
    d = dict(row)
    d.pop("embedding_blob", None)
    tags_raw = d.pop("ai_tags_json", None)
    if tags_raw:
        try:
            d["ai_tags"] = json.loads(tags_raw)
        except Exception:
            d["ai_tags"] = []
    else:
        d["ai_tags"] = []
    return d

FACES_DIR = DATA_DIR / "cache" / "faces"
FACES_DIR.mkdir(parents=True, exist_ok=True)

router = APIRouter(prefix="/v1")

class ConnectionManager:
    def __init__(self):
        self.active_connections: List[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        if websocket in self.active_connections:
            self.active_connections.remove(websocket)

    def broadcast(self, message: dict):
        import asyncio
        for conn in self.active_connections:
            try:
                asyncio.create_task(conn.send_json(message))
            except Exception:
                pass

manager = ConnectionManager()
watcher_service = LibraryWatcherService(broadcast_fn=manager.broadcast)

class SetFolderRequest(BaseModel):
    folder_path: str

class RenamePersonRequest(BaseModel):
    name: str

class MergePersonRequest(BaseModel):
    target_person_id: str

class CreateAlbumRequest(BaseModel):
    title: str
    asset_ids: Optional[List[str]] = None

class RenameAlbumRequest(BaseModel):
    title: str

class AlbumAssetsRequest(BaseModel):
    asset_ids: List[str]

class BatchAssetsRequest(BaseModel):
    action: str  # 'favorite' | 'unfavorite' | 'delete'
    asset_ids: List[str]

@router.get("/status")
def get_system_status():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as count FROM assets WHERE status = 'READY'")
    total_assets = cursor.fetchone()["count"]

    cursor.execute("SELECT SUM(file_size) as total_size FROM asset_paths")
    size_row = cursor.fetchone()
    total_bytes = size_row["total_size"] or 0

    cursor.execute("SELECT COUNT(*) as count FROM assets WHERE embedding_blob IS NOT NULL")
    ai_indexed_count = cursor.fetchone()["count"]

    cursor.execute("SELECT COUNT(*) as count FROM people")
    people_count = cursor.fetchone()["count"]

    watched_folder = watcher_service.get_watched_folder()
    conn.close()

    return {
        "status": "online",
        "watched_folder": watched_folder,
        "is_watching": bool(watched_folder and Path(watched_folder).exists()),
        "total_assets": total_assets,
        "ai_indexed_count": ai_indexed_count,
        "people_count": people_count,
        "ai_ready": ai_engine.is_ready,
        "total_size_mb": round(total_bytes / (1024 * 1024), 1),
        "total_size_gb": round(total_bytes / (1024 * 1024 * 1024), 2),
        "progress": watcher_service.get_progress()
    }

@router.get("/settings")
def read_settings():
    providers = get_ort_providers()
    db_mb = round(DB_PATH.stat().st_size / (1024 * 1024), 1) if DB_PATH.exists() else 0.0
    return {
        "settings": get_settings(),
        "hardware": {
            "providers": providers,
            "active_provider": providers[0] if providers else "CPUExecutionProvider",
            "ai_ready": ai_engine.is_ready,
        },
        "cache": {
            "thumbnails_mb": _dir_size_mb(THUMBNAIL_DIR),
            "faces_mb": _dir_size_mb(FACES_DIR),
            "db_mb": db_mb,
        },
    }

@router.post("/settings")
def update_app_settings(updates: dict):
    updated = save_settings(updates)
    return {"settings": updated}

@router.post("/system/install-models")
def install_ai_models():
    """Download missing ONNX AI models in background with WebSocket progress and hot-reload."""
    from backend.setup_models import ensure_models, missing_models
    from backend.app.pipeline.face_engine import face_detector

    miss = missing_models()
    if not miss:
        ai_engine._load_models()
        face_detector.reload()
        return {"status": "ready", "message": "All AI models are already installed."}

    def _run():
        try:
            def _on_prog(label: str, pct: int):
                manager.broadcast({
                    "type": "PROGRESS",
                    "progress": {
                        "active": True,
                        "stage": f"Downloading {label}",
                        "current": pct,
                        "total": 100,
                        "percent": pct,
                        "detail": label,
                    },
                })

            installed = ensure_models(on_progress=_on_prog)
            ai_engine._load_models()
            face_detector.reload()
            manager.broadcast({
                "type": "PROGRESS",
                "progress": {"active": False, "stage": "AI Models Ready", "current": 100, "total": 100, "percent": 100},
            })
            print(f"[Setup] Installed models: {installed}")
        except Exception as e:
            manager.broadcast({
                "type": "PROGRESS",
                "progress": {"active": False, "stage": "Model Download Failed", "current": 0, "total": 100, "percent": 0, "detail": str(e)},
            })
            print(f"[Setup] Error installing models: {e}")

    threading.Thread(target=_run, daemon=True).start()
    return {"status": "started", "missing": miss, "message": f"Downloading {len(miss)} AI model(s) in background..."}

@router.post("/library/reset")
def reset_library_index():
    watcher_service.stop_and_cancel()
    import time
    time.sleep(0.2)
    conn = get_db()
    conn.executescript("""
        DELETE FROM album_assets;
        DELETE FROM albums;
        DELETE FROM faces;
        DELETE FROM people;
        DELETE FROM asset_paths;
        DELETE FROM assets;
    """)
    conn.commit()
    conn.close()
    manager.broadcast({"type": "LIBRARY_RESET"})
    return {"message": "Library index cleared. Your original photos on disk were not touched."}

@router.post("/library/factory-reset")
def factory_reset_memora():
    """Stops watcher, cancels all active indexing/AI threads, wipes all SQLite tables + settings + watched folder, and deletes all cached thumbnails & face crops."""
    watcher_service.stop_and_cancel()
    import time, shutil
    time.sleep(0.3)

    conn = get_db()
    conn.executescript("""
        DELETE FROM album_assets;
        DELETE FROM albums;
        DELETE FROM faces;
        DELETE FROM people;
        DELETE FROM asset_paths;
        DELETE FROM assets;
        DELETE FROM library_roots;
        DELETE FROM app_settings;
    """)
    conn.commit()
    conn.execute("VACUUM")
    conn.close()

    for cache_dir in (THUMBNAIL_DIR, FACES_DIR):
        if cache_dir.exists():
            shutil.rmtree(cache_dir, ignore_errors=True)
            cache_dir.mkdir(parents=True, exist_ok=True)

    watcher_service._update_progress(False, "Idle", 0, 0, "")
    manager.broadcast({"type": "LIBRARY_RESET"})
    return {"message": "Factory reset complete. Database, settings, and caches wiped. Original photos untouched."}

@router.post("/settings/library")
def set_library_folder(req: SetFolderRequest):
    p = Path(req.folder_path)
    if not p.exists() or not p.is_dir():
        raise HTTPException(status_code=400, detail="Directory path does not exist on disk.")

    success = watcher_service.set_watched_folder(str(p.resolve()))
    if not success:
        raise HTTPException(status_code=500, detail="Failed to initialize directory watcher.")

    return {"message": "Library folder updated and watching initiated.", "path": str(p.resolve())}

@router.post("/library/reindex")
def trigger_reindex():
    folder = watcher_service.get_watched_folder()
    if not folder or not Path(folder).exists():
        raise HTTPException(status_code=400, detail="No valid library folder set.")

    threading.Thread(target=watcher_service._initial_crawl, args=(Path(folder), True), daemon=True).start()
    return {"message": "Full re-indexing and face recognition started in background."}

@router.post("/people/recluster")
def trigger_recluster():
    threading.Thread(target=watcher_service.recluster_all_faces, daemon=True).start()
    return {"message": "Face identity re-clustering started in background."}

@router.get("/home")
def get_home_feed():
    conn = get_db()
    cursor = conn.cursor()

    now = datetime.now()
    cur_month = now.month
    cur_day = now.day

    # 1. Hero Memory: Look for "On This Day" in previous years first
    cursor.execute("""
    SELECT a.*, p.path FROM assets a
    JOIN asset_paths p ON a.id = p.asset_id
    WHERE a.month = ? AND a.day = ? AND a.year < ?
    ORDER BY a.year DESC, a.is_favorite DESC LIMIT 1
    """, (cur_month, cur_day, now.year))
    hero_row = cursor.fetchone()

    if not hero_row:
        cursor.execute("""
        SELECT a.*, p.path FROM assets a
        JOIN asset_paths p ON a.id = p.asset_id
        ORDER BY a.is_favorite DESC, a.taken_at DESC LIMIT 1
        """)
        hero_row = cursor.fetchone()

    hero_memory = None
    if hero_row:
        hero_dict = _clean_asset(hero_row)
        years_ago = now.year - hero_dict["year"] if hero_dict["year"] else None
        title = f"On This Day · {years_ago} Years Ago" if years_ago and years_ago > 0 else "Featured Memory"
        hero_memory = {
            "id": hero_dict["id"],
            "title": title,
            "subtitle": f"{hero_dict['taken_at'][:10] if hero_dict.get('taken_at') else ''} · {hero_dict.get('camera_model') or 'Memory'}",
            "asset": hero_dict
        }

    # 2. Recent Days Clusters
    cursor.execute("""
    SELECT DISTINCT SUBSTR(taken_at, 1, 10) as date_str
    FROM assets WHERE taken_at IS NOT NULL
    ORDER BY date_str DESC LIMIT 3
    """)
    recent_dates = [r["date_str"] for r in cursor.fetchall()]

    recent_days = []
    for d in recent_dates:
        cursor.execute("""
        SELECT a.id, a.width, a.height, a.taken_at FROM assets a
        WHERE SUBSTR(a.taken_at, 1, 10) = ?
        ORDER BY a.taken_at DESC LIMIT 3
        """, (d,))
        items = [dict(r) for r in cursor.fetchall()]
        if items:
            dt = datetime.strptime(d, "%Y-%m-%d")
            formatted = dt.strftime("%A, %B %d")
            recent_days.append({
                "date": d,
                "label": formatted,
                "count": len(items),
                "thumbnails": [it["id"] for it in items],
                "lead_asset_id": items[0]["id"]
            })

    # 3. People with detected faces
    settings = get_settings()
    min_faces = 2 if settings.get("hide_singleton_faces", True) else 1
    cursor.execute("""
    SELECT p.*, COUNT(f.id) as face_count FROM people p
    LEFT JOIN faces f ON p.id = f.person_id
    GROUP BY p.id
    HAVING face_count >= ?
    ORDER BY (CASE WHEN p.name NOT GLOB 'Person [0-9]*' THEN 0 ELSE 1 END), face_count DESC LIMIT 8
    """, (min_faces,))
    people = [dict(r) for r in cursor.fetchall()]

    # 4. Auto-detected Albums / Trips
    cursor.execute("""
    SELECT alb.*, COUNT(aa.asset_id) as photo_count FROM albums alb
    LEFT JOIN album_assets aa ON alb.id = aa.album_id
    GROUP BY alb.id
    ORDER BY alb.created_at DESC LIMIT 4
    """)
    albums = [dict(r) for r in cursor.fetchall()]

    # 5. AI Auto-Categorization buckets (Report Snapshot 1)
    cursor.execute("""
    SELECT ai_category as name, COUNT(*) as count
    FROM assets
    WHERE status = 'READY' AND ai_category IS NOT NULL
    GROUP BY ai_category
    ORDER BY count DESC
    """)
    categories = [dict(r) for r in cursor.fetchall()]

    cursor.execute("SELECT COUNT(*) as cnt FROM assets")
    total_cnt = cursor.fetchone()["cnt"]

    # 6. On This Day / Memories Slideshow items (up to 20 photos)
    cursor.execute("""
    SELECT a.*, p.path FROM assets a
    JOIN asset_paths p ON a.id = p.asset_id
    WHERE a.status = 'READY' AND a.month = ? AND a.day = ?
    ORDER BY a.year DESC, a.is_favorite DESC LIMIT 20
    """, (cur_month, cur_day))
    otd_rows = cursor.fetchall()
    if len(otd_rows) < 5:
        cursor.execute("""
        SELECT a.*, p.path FROM assets a
        JOIN asset_paths p ON a.id = p.asset_id
        WHERE a.status = 'READY'
        ORDER BY a.is_favorite DESC, a.taken_at DESC LIMIT 20
        """)
        otd_rows = cursor.fetchall()
    on_this_day = [_clean_asset(r) for r in otd_rows]

    conn.close()

    return {
        "hero": hero_memory,
        "recent_days": recent_days,
        "people": people,
        "albums": albums,
        "categories": categories,
        "on_this_day": on_this_day,
        "total_assets": total_cnt
    }

@router.get("/photos")
def get_photos(
    limit: int = 100,
    offset: int = 0,
    year: Optional[int] = None,
    month: Optional[int] = None,
    favorite_only: bool = False,
    album_id: Optional[str] = None,
    person_id: Optional[str] = None,
    category: Optional[str] = None
):
    conn = get_db()
    cursor = conn.cursor()

    query = "SELECT DISTINCT a.*, p.path FROM assets a JOIN asset_paths p ON a.id = p.asset_id"
    params = []

    if album_id:
        query += " JOIN album_assets aa ON a.id = aa.asset_id WHERE aa.album_id = ?"
        params.append(album_id)
    elif person_id:
        query += " JOIN faces f ON a.id = f.asset_id WHERE f.person_id = ?"
        params.append(person_id)
    else:
        query += " WHERE a.status = 'READY'"

    if year:
        query += " AND a.year = ?"
        params.append(year)
    if month:
        query += " AND a.month = ?"
        params.append(month)
    if favorite_only:
        query += " AND a.is_favorite = 1"
    if category:
        query += " AND a.ai_category = ?"
        params.append(category)

    query += " ORDER BY a.taken_at DESC LIMIT ? OFFSET ?"
    params.extend([limit, offset])

    cursor.execute(query, tuple(params))
    assets = [_clean_asset(r) for r in cursor.fetchall()]
    conn.close()

    return {"count": len(assets), "offset": offset, "assets": assets}

@router.get("/people")
def get_people(include_all: bool = False):
    settings = get_settings()
    min_faces = 1 if (include_all or not settings.get("hide_singleton_faces", True)) else 2
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT p.*, COUNT(f.id) as face_count FROM people p
    LEFT JOIN faces f ON p.id = f.person_id
    GROUP BY p.id
    HAVING face_count >= ?
    ORDER BY face_count DESC
    """, (min_faces,))
    people = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return {"people": people}

@router.delete("/people/{person_id}")
def delete_person(person_id: str):
    """Deletes an unwanted person cluster and its detected face entries (never touches original photos)."""
    conn = get_db()
    cursor = conn.cursor()
    face_rows = cursor.execute("SELECT id FROM faces WHERE person_id = ?", (person_id,)).fetchall()
    for r in face_rows:
        thumb = FACES_DIR / f"{r['id']}.webp"
        if thumb.exists():
            try:
                thumb.unlink()
            except Exception:
                pass
    cursor.execute("DELETE FROM faces WHERE person_id = ?", (person_id,))
    cursor.execute("DELETE FROM people WHERE id = ?", (person_id,))
    conn.commit()
    conn.close()
    return {"deleted": person_id}

@router.post("/people/{person_id}/rename")
def rename_person(person_id: str, req: RenamePersonRequest):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("UPDATE people SET name = ? WHERE id = ?", (req.name.strip(), person_id))
    conn.commit()
    conn.close()
    return {"id": person_id, "name": req.name.strip()}

@router.post("/people/{source_person_id}/merge")
def merge_person_into(source_person_id: str, req: MergePersonRequest):
    if source_person_id == req.target_person_id:
        raise HTTPException(status_code=400, detail="Cannot merge a person into themselves.")
    conn = get_db()
    cursor = conn.cursor()
    target = cursor.execute("SELECT id, name FROM people WHERE id = ?", (req.target_person_id,)).fetchone()
    if not target:
        conn.close()
        raise HTTPException(status_code=404, detail="Target person not found.")
    cursor.execute(
        "UPDATE faces SET person_id = ? WHERE person_id = ?",
        (req.target_person_id, source_person_id),
    )
    cursor.execute("DELETE FROM people WHERE id = ?", (source_person_id,))
    conn.commit()
    conn.close()
    return {"merged_into": req.target_person_id, "name": target["name"]}

@router.post("/people/{person_id}/remove-asset/{asset_id}")
def remove_asset_from_person(person_id: str, asset_id: str):
    """Rolls back a wrongly assigned face from a person's album into a separate unnamed cluster."""
    import uuid
    conn = get_db()
    cursor = conn.cursor()
    faces = cursor.execute(
        "SELECT id FROM faces WHERE person_id = ? AND asset_id = ?",
        (person_id, asset_id),
    ).fetchall()
    if not faces:
        conn.close()
        raise HTTPException(status_code=404, detail="Face not found for this person in this photo.")

    # Move detached face(s) into a new unnamed cluster so it appears back in Add More
    count = cursor.execute("SELECT COUNT(*) FROM people").fetchone()[0]
    new_pid = str(uuid.uuid4())[:8]
    cursor.execute(
        "INSERT INTO people (id, name, kind, cover_face_id) VALUES (?, ?, 'person', ?)",
        (new_pid, f"Person {count + 1}", faces[0]["id"]),
    )
    face_ids = [f["id"] for f in faces]
    placeholders = ",".join("?" for _ in face_ids)
    cursor.execute(
        f"UPDATE faces SET person_id = ? WHERE id IN ({placeholders})",
        tuple([new_pid] + face_ids),
    )

    # Update cover_face_id if the removed face was the person's cover
    person_row = cursor.execute("SELECT cover_face_id FROM people WHERE id = ?", (person_id,)).fetchone()
    if person_row and person_row["cover_face_id"] in face_ids:
        next_face = cursor.execute(
            "SELECT id FROM faces WHERE person_id = ? ORDER BY confidence DESC LIMIT 1",
            (person_id,),
        ).fetchone()
        cursor.execute(
            "UPDATE people SET cover_face_id = ? WHERE id = ?",
            (next_face["id"] if next_face else None, person_id),
        )

    conn.commit()
    conn.close()
    return {"removed_from": person_id, "asset_id": asset_id, "new_person_id": new_pid}

@router.get("/albums")
def get_albums():
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT alb.*, COUNT(aa.asset_id) as photo_count FROM albums alb
    LEFT JOIN album_assets aa ON alb.id = aa.album_id
    GROUP BY alb.id
    ORDER BY alb.auto ASC, alb.created_at DESC
    """)
    albums = [dict(r) for r in cursor.fetchall()]
    conn.close()
    return {"albums": albums}

@router.post("/albums")
def create_album(req: CreateAlbumRequest):
    import uuid, re
    title = req.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Album title cannot be empty.")
    album_id = f"custom_{re.sub(r'[^a-z0-9]+', '_', title.lower()).strip('_')}_{str(uuid.uuid4())[:4]}"
    cover = req.asset_ids[0] if req.asset_ids else None
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute(
        "INSERT INTO albums (id, type, title, subtitle, cover_asset_id, auto) VALUES (?, 'custom', ?, 'Custom Album', ?, 0)",
        (album_id, title, cover),
    )
    if req.asset_ids:
        for idx, aid in enumerate(req.asset_ids):
            cursor.execute(
                "INSERT OR IGNORE INTO album_assets (album_id, asset_id, sort_order) VALUES (?, ?, ?)",
                (album_id, aid, idx),
            )
    conn.commit()
    conn.close()
    return {"id": album_id, "title": title, "photo_count": len(req.asset_ids or [])}

@router.post("/albums/{album_id}/rename")
def rename_album(album_id: str, req: RenameAlbumRequest):
    title = req.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Title cannot be empty.")
    conn = get_db()
    conn.execute("UPDATE albums SET title = ? WHERE id = ?", (title, album_id))
    conn.commit()
    conn.close()
    return {"id": album_id, "title": title}

@router.delete("/albums/{album_id}")
def delete_album(album_id: str):
    conn = get_db()
    conn.execute("DELETE FROM albums WHERE id = ?", (album_id,))
    conn.commit()
    conn.close()
    return {"deleted": album_id}

@router.post("/albums/smart-discover")
def discover_smart_albums():
    """
    Cluster uncategorized mixed-folder photos & videos into smart event/trip albums
    using capture-time sessions, SigLIP scene tags, calendar events, and optional
    online reverse-geocoding (only when strictly_offline is False).
    """
    from collections import Counter
    import urllib.request

    settings = get_settings()
    strictly_offline = bool(settings.get("strictly_offline", True))

    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
        SELECT id, taken_at, ai_category, ai_tags_json, lat, lon
        FROM assets
        WHERE status = 'READY'
          AND taken_at IS NOT NULL
          AND id NOT IN (
              SELECT aa.asset_id FROM album_assets aa
              JOIN albums alb ON aa.album_id = alb.id
              WHERE alb.type IN ('custom', 'smart')
          )
        ORDER BY taken_at ASC
    """)
    rows = [dict(r) for r in cursor.fetchall()]

    if not rows:
        conn.close()
        return {"created": 0, "albums": []}

    # Group into time-continuous sessions (gap <= 8 hours)
    sessions = []
    current_session = []
    prev_dt = None
    for r in rows:
        try:
            dt = datetime.fromisoformat(str(r["taken_at"]).replace("Z", "+00:00")).replace(tzinfo=None)
        except Exception:
            continue
        if prev_dt is not None and (dt - prev_dt).total_seconds() > 8 * 3600:
            if len(current_session) >= 4:
                sessions.append(current_session)
            current_session = []
        current_session.append((r, dt))
        prev_dt = dt
    if len(current_session) >= 4:
        sessions.append(current_session)

    created_albums = []
    for sess in sessions:
        lead_row, lead_dt = sess[0]
        album_id = f"smart_{lead_row['id']}"
        existing = cursor.execute("SELECT id FROM albums WHERE id = ?", (album_id,)).fetchone()
        if existing:
            continue

        # 1. Calendar event detection
        title = None
        subtitle = "Smart Event · Click to rename"
        m, d = lead_dt.month, lead_dt.day
        if (m == 12 and d == 31) or (m == 1 and d == 1):
            title = f"New Year's Celebration {lead_dt.year}"
            subtitle = "Smart Holiday Album"
        elif m == 12 and d in (24, 25):
            title = f"Christmas {lead_dt.year}"
            subtitle = "Smart Holiday Album"
        elif m == 10 and d == 31:
            title = f"Halloween {lead_dt.year}"
            subtitle = "Smart Holiday Album"
        elif m == 2 and d == 14:
            title = f"Valentine's Day {lead_dt.year}"
            subtitle = "Smart Holiday Album"

        # 2. Optional online reverse geocoding (only if strictly_offline is False)
        if not title and not strictly_offline:
            gps_item = next((r for r, _ in sess if r.get("lat") is not None and r.get("lon") is not None), None)
            if gps_item:
                try:
                    url = f"https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat={gps_item['lat']}&lon={gps_item['lon']}&zoom=10"
                    req = urllib.request.Request(url, headers={"User-Agent": "MemoraLocalPhotos/1.0"})
                    with urllib.request.urlopen(req, timeout=2.5) as resp:
                        geo = json.loads(resp.read().decode("utf-8"))
                        addr = geo.get("address", {})
                        place = addr.get("city") or addr.get("town") or addr.get("state_district") or addr.get("state")
                        if place:
                            title = f"{place} · {lead_dt.strftime('%b %Y')}"
                            subtitle = "Smart Location Album"
                except Exception:
                    pass

        # 3. Local SigLIP category/tag inference
        if not title:
            tag_counts: Counter = Counter()
            for r, _ in sess:
                if r.get("ai_category"):
                    tag_counts[r["ai_category"]] += 1
                if r.get("ai_tags_json"):
                    try:
                        for t in json.loads(r["ai_tags_json"]):
                            tag_counts[t] += 1
                    except Exception:
                        pass
            n = len(sess)
            if tag_counts:
                top_tag, top_cnt = tag_counts.most_common(1)[0]
                if top_cnt / n >= 0.30:
                    if top_tag in ("Celebration", "Party", "Wedding", "Birthday", "Concert", "Group of Friends"):
                        title = f"Celebration · {lead_dt.strftime('%b %d, %Y')}"
                        subtitle = "Smart Event · Click to rename"
                    elif top_tag in ("Beach & Ocean", "Mountains", "Travel", "Sunset"):
                        title = f"{top_tag} · {lead_dt.strftime('%b %Y')}"
                        subtitle = "Smart Trip · Click to rename"
                    elif top_tag in ("Food", "Restaurant"):
                        title = f"Dining Out · {lead_dt.strftime('%b %d, %Y')}"
                        subtitle = "Smart Outing · Click to rename"

        # 4. Fallback: ask user to name it
        if not title:
            title = f"Unnamed Event · {lead_dt.strftime('%b %d, %Y')}"
            subtitle = "Needs your name — click to rename"

        cursor.execute(
            "INSERT INTO albums (id, type, title, subtitle, cover_asset_id, auto) VALUES (?, 'smart', ?, ?, ?, 1)",
            (album_id, title, subtitle, lead_row["id"]),
        )
        for idx, (r, _) in enumerate(sess):
            cursor.execute(
                "INSERT OR IGNORE INTO album_assets (album_id, asset_id, sort_order) VALUES (?, ?, ?)",
                (album_id, r["id"], idx),
            )
        created_albums.append({"id": album_id, "title": title, "subtitle": subtitle, "photo_count": len(sess)})

    conn.commit()
    conn.close()
    return {"created": len(created_albums), "albums": created_albums}

@router.post("/albums/{album_id}/assets")
def add_assets_to_album(album_id: str, req: AlbumAssetsRequest):
    conn = get_db()
    cursor = conn.cursor()
    for aid in req.asset_ids:
        cursor.execute(
            "INSERT OR IGNORE INTO album_assets (album_id, asset_id) VALUES (?, ?)",
            (album_id, aid),
        )
    if req.asset_ids:
        cursor.execute(
            "UPDATE albums SET cover_asset_id = COALESCE(cover_asset_id, ?) WHERE id = ?",
            (req.asset_ids[0], album_id),
        )
    conn.commit()
    conn.close()
    return {"album_id": album_id, "added": len(req.asset_ids)}

@router.post("/albums/{album_id}/assets/remove")
def remove_assets_from_album(album_id: str, req: AlbumAssetsRequest):
    if not req.asset_ids:
        return {"removed": 0}
    conn = get_db()
    placeholders = ",".join("?" for _ in req.asset_ids)
    conn.execute(
        f"DELETE FROM album_assets WHERE album_id = ? AND asset_id IN ({placeholders})",
        tuple([album_id] + req.asset_ids),
    )
    conn.commit()
    conn.close()
    return {"album_id": album_id, "removed": len(req.asset_ids)}

@router.post("/assets/batch")
def batch_assets_action(req: BatchAssetsRequest):
    if not req.asset_ids:
        return {"updated": 0}
    conn = get_db()
    cursor = conn.cursor()
    placeholders = ",".join("?" for _ in req.asset_ids)
    if req.action == "favorite":
        cursor.execute(f"UPDATE assets SET is_favorite = 1 WHERE id IN ({placeholders})", tuple(req.asset_ids))
    elif req.action == "unfavorite":
        cursor.execute(f"UPDATE assets SET is_favorite = 0 WHERE id IN ({placeholders})", tuple(req.asset_ids))
    elif req.action == "delete":
        cursor.execute(f"DELETE FROM assets WHERE id IN ({placeholders})", tuple(req.asset_ids))
        for aid in req.asset_ids:
            for sz in ("small", "large"):
                p = THUMBNAIL_DIR / f"{aid}_{sz}.webp"
                p.unlink(missing_ok=True)
    else:
        conn.close()
        raise HTTPException(status_code=400, detail="Unsupported batch action.")
    conn.commit()
    conn.close()
    return {"action": req.action, "count": len(req.asset_ids)}

@router.get("/places")
def get_places():
    """Returns GPS-tagged assets plus trip/folder locations for the Places & Map view."""
    conn = get_db()
    cursor = conn.cursor()
    geo_rows = cursor.execute("""
    SELECT a.id, a.lat, a.lon, a.place_name, a.taken_at, a.ai_caption, p.path
    FROM assets a
    JOIN asset_paths p ON a.id = p.asset_id
    WHERE a.status = 'READY' AND a.lat IS NOT NULL AND a.lon IS NOT NULL
    ORDER BY a.taken_at DESC
    """).fetchall()
    geotagged = [dict(r) for r in geo_rows]

    trip_rows = cursor.execute("""
    SELECT alb.id, alb.title, alb.subtitle, alb.cover_asset_id, COUNT(aa.asset_id) as photo_count
    FROM albums alb
    LEFT JOIN album_assets aa ON alb.id = aa.album_id
    GROUP BY alb.id
    HAVING photo_count > 0
    ORDER BY photo_count DESC
    """).fetchall()
    trip_places = [dict(r) for r in trip_rows]
    conn.close()
    return {"geotagged": geotagged, "trip_places": trip_places}

@router.get("/assets/{asset_id}")
def get_asset_detail(asset_id: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("""
    SELECT a.*, p.path, p.file_size FROM assets a
    JOIN asset_paths p ON a.id = p.asset_id
    WHERE a.id = ?
    """, (asset_id,))
    row = cursor.fetchone()

    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Asset not found")

    asset_data = _clean_asset(row)

    # Fetch detected faces for this asset
    cursor.execute("""
    SELECT f.id, f.asset_id, f.box_json, f.confidence, f.person_id, p.name as person_name FROM faces f
    LEFT JOIN people p ON f.person_id = p.id
    WHERE f.asset_id = ?
    """, (asset_id,))
    faces = [dict(r) for r in cursor.fetchall()]
    conn.close()

    asset_data["faces"] = faces
    return asset_data

@router.get("/assets/{asset_id}/thumb")
def get_thumbnail(asset_id: str, size: str = Query("small", pattern="^(small|large)$")):
    headers = {"Cache-Control": "public, max-age=31536000, immutable"}
    path = THUMBNAIL_DIR / f"{asset_id}_{size}.webp"
    if not path.exists():
        alt = THUMBNAIL_DIR / f"{asset_id}_large.webp"
        if alt.exists():
            return FileResponse(alt, media_type="image/webp", headers=headers)
        raise HTTPException(status_code=404, detail="Thumbnail not yet generated")
    return FileResponse(path, media_type="image/webp", headers=headers)

@router.get("/faces/{face_id}/thumb")
def get_face_thumbnail(face_id: str):
    path = FACES_DIR / f"{face_id}.webp"
    if not path.exists():
        raise HTTPException(status_code=404, detail="Face thumbnail not found")
    return FileResponse(path, media_type="image/webp", headers={"Cache-Control": "public, max-age=31536000, immutable"})

@router.get("/assets/{asset_id}/original")
def get_original(asset_id: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("SELECT path, mime_type FROM asset_paths p JOIN assets a ON p.asset_id = a.id WHERE a.id = ? LIMIT 1", (asset_id,))
    row = cursor.fetchone()
    conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="Asset path not found")
    file_path = Path(row["path"])
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File on disk has been moved or deleted")

    return FileResponse(file_path, media_type=row["mime_type"])

@router.post("/assets/{asset_id}/favorite")
def toggle_favorite(asset_id: str):
    conn = get_db()
    cursor = conn.cursor()
    cursor.execute("UPDATE assets SET is_favorite = (1 - is_favorite) WHERE id = ?", (asset_id,))
    cursor.execute("SELECT is_favorite FROM assets WHERE id = ?", (asset_id,))
    row = cursor.fetchone()
    conn.commit()
    conn.close()

    if not row:
        raise HTTPException(status_code=404, detail="Asset not found")
    return {"id": asset_id, "is_favorite": bool(row["is_favorite"])}

@router.post("/search")
def search_assets(q: str = Query(...), limit: int = 60, offset: int = 0):
    import re
    raw_q = q.strip()
    q_low = raw_q.lower()
    conn = get_db()
    cursor = conn.cursor()

    # 1. Extract structured entities from natural language (People, Albums, Year, Favorites)
    all_people = [dict(r) for r in cursor.execute("SELECT id, name FROM people").fetchall()]
    matched_people = []
    consumed = []
    for p in all_people:
        pname = (p["name"] or "").strip().lower()
        if pname and len(pname) >= 2 and not pname.startswith("person ") and re.search(rf"\b{re.escape(pname)}\b", q_low):
            matched_people.append(p)
            consumed.append(pname)

    all_albums = [dict(r) for r in cursor.execute("SELECT id, title FROM albums").fetchall()]
    matched_album = None
    for alb in all_albums:
        atitle = (alb["title"] or "").strip().lower()
        if atitle and re.search(rf"\b{re.escape(atitle)}\b", q_low):
            matched_album = alb
            consumed.append(atitle)
            break

    year_match = re.search(r"\b(20[0-2][0-9])\b", q_low)
    year_filter = int(year_match.group(1)) if year_match else None
    if year_match:
        consumed.append(year_match.group(1))

    fav_only = bool(re.search(r"\b(favorite|favorites|starred)\b", q_low))
    if fav_only:
        consumed.extend(["favorite", "favorites", "starred"])

    # 2. Build structured SQL filter if entities were detected
    joins = []
    wheres = ["a.status = 'READY'"]
    params: list = []

    for idx, person in enumerate(matched_people):
        alias = f"fp{idx}"
        joins.append(f"JOIN faces {alias} ON a.id = {alias}.asset_id")
        wheres.append(f"{alias}.person_id = ?")
        params.append(person["id"])

    if matched_album:
        joins.append("JOIN album_assets aa_f ON a.id = aa_f.asset_id")
        wheres.append("aa_f.album_id = ?")
        params.append(matched_album["id"])

    if year_filter:
        wheres.append("a.year = ?")
        params.append(year_filter)

    if fav_only:
        wheres.append("a.is_favorite = 1")

    has_structured = bool(matched_people or matched_album or year_filter or fav_only)

    # 3. Clean conversational filler to isolate the pure visual query for SigLIP
    visual_q = q_low
    for tok in consumed:
        visual_q = re.sub(rf"\b{re.escape(tok)}\b", " ", visual_q)
    for pat in [
        r"\b(show me|find me|get me|search for|look for|please)\b",
        r"\b(all|the|a|an|some|any|my|our|images|image|photos|photo|pictures|picture|pics|videos|video)\b",
        r"\b(of|from|with|in|on|at|for|taken|during|wearing)\b",
    ]:
        visual_q = re.sub(pat, " ", visual_q)
    visual_q = re.sub(r"\s+", " ", visual_q).strip()

    # 4. Exact metadata/person/album matches (when user searches camera, filename, person, etc.)
    term = f"%{q_low}%"
    keyword_rows = cursor.execute("""
    SELECT DISTINCT a.*, p.path FROM assets a
    JOIN asset_paths p ON a.id = p.asset_id
    LEFT JOIN faces f ON a.id = f.asset_id
    LEFT JOIN people peo ON f.person_id = peo.id
    LEFT JOIN album_assets aa ON a.id = aa.asset_id
    LEFT JOIN albums alb ON aa.album_id = alb.id
    WHERE a.status = 'READY' AND (
        LOWER(a.camera_make) LIKE ? OR
        LOWER(a.camera_model) LIKE ? OR
        LOWER(p.path) LIKE ? OR
        LOWER(peo.name) LIKE ? OR
        LOWER(alb.title) LIKE ? OR
        CAST(a.year AS TEXT) LIKE ?
    )
    ORDER BY a.taken_at DESC LIMIT 500
    """, (term, term, term, term, term, term)).fetchall()
    keyword_assets = {_clean_asset(r)["id"]: _clean_asset(r) for r in keyword_rows}

    # 5. Fetch candidates (either structured subset or all READY assets) & rank with SigLIP
    cand_sql = f"SELECT DISTINCT a.*, p.path FROM assets a JOIN asset_paths p ON a.id = p.asset_id {' '.join(joins)} WHERE {' AND '.join(wheres)} ORDER BY a.taken_at DESC"
    cand_rows = cursor.execute(cand_sql, tuple(params)).fetchall()

    ranked_results = []
    if visual_q and len(visual_q) >= 2 and ai_engine.is_ready and cand_rows:
        query_vec = ai_engine.encode_text(visual_q)
        q_dim = query_vec.shape[0]
        if np.linalg.norm(query_vec) > 0:
            emb_rows = [r for r in cand_rows if r["embedding_blob"] and len(r["embedding_blob"]) == q_dim * 4]
            if emb_rows:
                vecs = np.stack([np.frombuffer(r["embedding_blob"], dtype=np.float32) for r in emb_rows])
                sims = vecs @ query_vec
                mean_sim = float(np.mean(sims))
                std_sim = float(np.std(sims))
                max_sim = float(np.max(sims))

                prec = get_settings().get("search_precision", "balanced")
                # Keep top matches first and allow infinite scroll up to 500 ranked results
                if prec == "strict":
                    cutoff = max(mean_sim + 1.4 * std_sim, max_sim - 0.045)
                elif prec == "broad":
                    cutoff = float(np.min(sims)) - 1.0
                else:
                    cutoff = mean_sim - 0.25 * std_sim

                scored = []
                for idx, r in enumerate(emb_rows):
                    sim = float(sims[idx])
                    is_kw = r["id"] in keyword_assets
                    if (max_sim >= 0.015 and sim >= cutoff) or is_kw:
                        item = _clean_asset(r)
                        boost = 0.06 if is_kw else 0.0
                        item["similarity_score"] = round(sim, 3)
                        scored.append((sim + boost, item))
                scored.sort(key=lambda x: x[0], reverse=True)
                ranked_results = [item for _, item in scored[:500]]

    if not ranked_results and has_structured:
        ranked_results = [_clean_asset(r) for r in cand_rows[:500]]
    elif not ranked_results:
        ranked_results = list(keyword_assets.values())[:500]

    total_matches = len(ranked_results)
    page_assets = ranked_results[offset : offset + limit]
    has_more = (offset + limit) < total_matches

    conn.close()
    return {
        "query": q,
        "mode": "semantic_siglip" if ai_engine.is_ready else "metadata",
        "results_count": len(page_assets),
        "total_matches": total_matches,
        "has_more": has_more,
        "assets": page_assets,
    }

@router.websocket("/events")
async def websocket_events(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)
