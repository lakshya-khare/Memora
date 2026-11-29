import os
import time
import json
import uuid
import threading
import numpy as np
from pathlib import Path
from typing import Optional, Set, Dict, Any, List
from watchdog.observers import Observer
from watchdog.events import FileSystemEventHandler
from backend.app.core.config import SUPPORTED_IMAGE_EXTS, SUPPORTED_VIDEO_EXTS, PIPELINE_VERSION, THUMBNAIL_DIR
from backend.app.core.db import get_db, get_settings
from backend.app.pipeline.metadata import process_file_metadata, generate_video_thumbnails
from backend.app.pipeline.face_engine import face_detector, cluster_faces_agglomerative
from backend.app.pipeline.models import ai_engine


class LibrarySyncHandler(FileSystemEventHandler):
    def __init__(self, broadcast_fn=None):
        super().__init__()
        self.broadcast_fn = broadcast_fn
        self._processing: Set[str] = set()

    def _is_supported(self, path_str: str) -> bool:
        ext = Path(path_str).suffix.lower()
        return ext in SUPPORTED_IMAGE_EXTS or ext in SUPPORTED_VIDEO_EXTS

    def _wait_for_settle(self, path: Path) -> bool:
        try:
            last_size = -1
            for _ in range(5):
                if not path.exists():
                    return False
                current_size = path.stat().st_size
                if current_size == last_size and current_size > 0:
                    return True
                last_size = current_size
                time.sleep(0.3)
            return True
        except Exception:
            return False

    def _is_already_indexed_up_to_date(self, file_path: Path) -> bool:
        """Fast stat check to prevent ever re-scanning or re-embedding unchanged files."""
        try:
            stat = file_path.stat()
            path_str = str(file_path.resolve())
            conn = get_db()
            row = conn.execute(
                """
                SELECT a.status, a.media_type, a.pipeline_version, a.embedding_blob IS NOT NULL as has_emb,
                       p.file_size, p.mtime
                FROM asset_paths p
                JOIN assets a ON p.asset_id = a.id
                WHERE p.path = ?
                """,
                (path_str,),
            ).fetchone()
            conn.close()
            if not row:
                return False
            if (
                row["status"] == "READY"
                and (row["pipeline_version"] or 1) >= PIPELINE_VERSION
                and row["file_size"] == stat.st_size
                and abs(row["mtime"] - stat.st_mtime) < 0.05
                and (row["media_type"] != "photo" or row["has_emb"])
            ):
                return True
            return False
        except Exception:
            return False

    def _index_file(self, file_path: Path, skip_if_unchanged: bool = True):
        path_str = str(file_path.resolve())
        if path_str in self._processing:
            return
        if skip_if_unchanged and self._is_already_indexed_up_to_date(file_path):
            return

        self._processing.add(path_str)
        try:
            if not self._wait_for_settle(file_path):
                return

            data = process_file_metadata(file_path)
            conn = get_db()
            cursor = conn.cursor()

            # 1. Upsert Asset
            cursor.execute(
                """
                INSERT INTO assets (
                    id, content_hash, mime_type, media_type, width, height, duration,
                    taken_at, year, month, day, camera_make, camera_model,
                    iso, focal_length, f_number, exposure_time, lat, lon,
                    status, pipeline_version
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'READY', ?)
                ON CONFLICT(content_hash) DO UPDATE SET
                    width=excluded.width,
                    height=excluded.height,
                    duration=excluded.duration,
                    status='READY',
                    pipeline_version=excluded.pipeline_version;
                """,
                (
                    data["id"], data["content_hash"], data["mime_type"], data["media_type"],
                    data["width"], data["height"], data.get("duration"), data["taken_at"], data["year"],
                    data["month"], data["day"], data["camera_make"], data["camera_model"],
                    data["iso"], data["focal_length"], data["f_number"], data["exposure_time"],
                    data["lat"], data["lon"], PIPELINE_VERSION,
                ),
            )

            # 2. Upsert Path
            cursor.execute(
                """
                INSERT INTO asset_paths (asset_id, path, file_size, mtime, is_primary)
                VALUES (?, ?, ?, ?, 1)
                ON CONFLICT(path) DO UPDATE SET
                    file_size=excluded.file_size,
                    mtime=excluded.mtime,
                    last_seen=datetime('now');
                """,
                (data["id"], data["path"], data["file_size"], data["mtime"]),
            )

            # 3. Multimodal Semantic Embedding + AI Captioning + Auto-Categorization (Photos + Video Keyframes)
            if ai_engine.is_ready:
                embed_target = file_path if data["media_type"] == "photo" else (THUMBNAIL_DIR / f"{data['id']}_large.webp")
                if embed_target.exists():
                    vec = ai_engine.encode_image(embed_target)
                    if np.linalg.norm(vec) > 0:
                        ai_category, ai_caption, ai_tags = ai_engine.analyze_image_semantics(vec)
                        cursor.execute(
                            """
                            UPDATE assets
                            SET ai_category = ?, ai_caption = ?, ai_tags_json = ?, embedding_blob = ?, pipeline_version = ?
                            WHERE id = ?
                            """,
                            (ai_category, ai_caption, json.dumps(ai_tags), vec.tobytes(), PIPELINE_VERSION, data["id"]),
                        )

            # 4. Real Face Detection (SCRFD-10G + 5-pt Alignment + ArcFace-R50)
            if data["media_type"] == "photo":
                cursor.execute("DELETE FROM faces WHERE asset_id = ?", (data["id"],))
                detected_faces = face_detector.detect_faces(file_path)
                for face in detected_faces:
                    emb = face.get("embedding")
                    person_id = face_detector.match_or_create_person(cursor, face["id"], emb)
                    emb_blob = emb.tobytes() if emb is not None else None
                    cursor.execute(
                        """
                        INSERT OR REPLACE INTO faces (id, asset_id, box_json, confidence, person_id, embedding_blob)
                        VALUES (?, ?, ?, ?, ?, ?)
                        """,
                        (face["id"], data["id"], json.dumps(face["box"]), face["confidence"], person_id, emb_blob),
                    )

            # 5. Auto-Album / Trip Grouping from Subfolder
            settings = get_settings()
            folder_name = file_path.parent.name
            if settings.get("auto_albums", True) and folder_name and folder_name.lower() not in ("pictures", "photos", "downloads", "desktop"):
                album_id = folder_name.lower().replace(" ", "_")
                clean_title = folder_name.title()
                cursor.execute(
                    """
                    INSERT OR IGNORE INTO albums (id, type, title, subtitle, cover_asset_id)
                    VALUES (?, 'trip', ?, ?, ?)
                    """,
                    (album_id, clean_title, f"{data['year'] or ''} Memories", data["id"]),
                )
                cursor.execute(
                    "INSERT OR IGNORE INTO album_assets (album_id, asset_id) VALUES (?, ?)",
                    (album_id, data["id"]),
                )

            # Check if library root was reset/cleared while processing this file
            root_active = cursor.execute("SELECT COUNT(*) FROM library_roots WHERE online = 1").fetchone()[0]
            if root_active == 0:
                conn.close()
                return

            conn.commit()
            conn.close()

            if self.broadcast_fn:
                self.broadcast_fn({"type": "ASSET_ADDED", "asset_id": data["id"], "path": data["path"]})

        except Exception as e:
            print(f"[Watcher] Error indexing {file_path}: {e}")
        finally:
            self._processing.discard(path_str)

    def on_created(self, event):
        if not event.is_directory and self._is_supported(event.src_path):
            threading.Thread(target=self._index_file, args=(Path(event.src_path), False), daemon=True).start()

    def on_modified(self, event):
        if not event.is_directory and self._is_supported(event.src_path):
            threading.Thread(target=self._index_file, args=(Path(event.src_path), True), daemon=True).start()

    def on_deleted(self, event):
        if not event.is_directory and self._is_supported(event.src_path):
            path_str = str(Path(event.src_path).resolve())
            conn = get_db()
            cursor = conn.cursor()
            root_active = cursor.execute("SELECT COUNT(*) FROM library_roots WHERE online = 1").fetchone()[0]
            if root_active == 0:
                conn.close()
                return
            cursor.execute("DELETE FROM asset_paths WHERE path = ?", (path_str,))
            cursor.execute("DELETE FROM assets WHERE id NOT IN (SELECT DISTINCT asset_id FROM asset_paths)")
            conn.commit()
            conn.close()
            if self.broadcast_fn:
                self.broadcast_fn({"type": "ASSET_DELETED", "path": path_str})

    def on_moved(self, event):
        if not event.is_directory and self._is_supported(event.dest_path):
            old_path = str(Path(event.src_path).resolve())
            new_path = str(Path(event.dest_path).resolve())
            conn = get_db()
            cursor = conn.cursor()
            root_active = cursor.execute("SELECT COUNT(*) FROM library_roots WHERE online = 1").fetchone()[0]
            if root_active == 0:
                conn.close()
                return
            cursor.execute("UPDATE asset_paths SET path = ? WHERE path = ?", (new_path, old_path))
            conn.commit()
            conn.close()
            if self.broadcast_fn:
                self.broadcast_fn({"type": "ASSET_MOVED", "old_path": old_path, "new_path": new_path})


class LibraryWatcherService:
    def __init__(self, broadcast_fn=None):
        self.broadcast_fn = broadcast_fn
        self.observer: Optional[Observer] = None
        self.current_watched_path: Optional[str] = None
        self._is_scanning = False
        self._lock = threading.Lock()
        self._generation = 0
        self._cancel_event = threading.Event()
        self.progress: Dict[str, Any] = {
            "active": False,
            "stage": "Idle",
            "current": 0,
            "total": 0,
            "percent": 100,
            "detail": "",
        }

    def _update_progress(self, active: bool, stage: str, current: int, total: int, detail: str = ""):
        pct = int(round((current / total) * 100)) if total > 0 else (0 if active else 100)
        with self._lock:
            self.progress = {
                "active": active,
                "stage": stage,
                "current": current,
                "total": total,
                "percent": min(100, max(0, pct)),
                "detail": detail,
            }
        if self.broadcast_fn:
            self.broadcast_fn({"type": "PROGRESS", "progress": self.progress})

    def get_progress(self) -> Dict[str, Any]:
        with self._lock:
            return dict(self.progress)

    def get_watched_folder(self) -> Optional[str]:
        conn = get_db()
        row = conn.execute("SELECT path FROM library_roots WHERE online = 1 ORDER BY id DESC LIMIT 1").fetchone()
        conn.close()
        return row["path"] if row else None

    def start(self):
        folder = self.get_watched_folder()
        if folder and Path(folder).exists():
            self._watch_directory(folder)
            threading.Thread(target=self._startup_sync_and_backfill, args=(Path(folder),), daemon=True).start()

    def _startup_sync_and_backfill(self, root_path: Path):
        self.backfill_v2()
        self._initial_crawl(root_path, force_recheck=False)

    def stop_and_cancel(self):
        """Immediately cancels any active crawl/backfill thread and stops the OS watcher."""
        with self._lock:
            self._generation += 1
            self._cancel_event.set()
            self._is_scanning = False
        if self.observer:
            try:
                self.observer.stop()
                self.observer.join(timeout=2.0)
            except Exception:
                pass
            self.observer = None
        self.current_watched_path = None
        self._update_progress(False, "Idle", 0, 0, "")

    def set_watched_folder(self, new_folder_path: str) -> bool:
        path = Path(new_folder_path).resolve()
        if not path.exists() or not path.is_dir():
            return False

        self.stop_and_cancel()
        self._cancel_event.clear()

        conn = get_db()
        conn.execute("UPDATE library_roots SET online = 0")
        conn.execute("INSERT OR REPLACE INTO library_roots (path, online) VALUES (?, 1)", (str(path),))
        conn.commit()
        conn.close()

        self._watch_directory(str(path))
        threading.Thread(target=self._initial_crawl, args=(path, False), daemon=True).start()
        return True

    def _watch_directory(self, folder_str: str):
        if self.observer:
            try:
                self.observer.stop()
                self.observer.join(timeout=2.0)
            except Exception:
                pass

        self.current_watched_path = folder_str
        self.observer = Observer()
        handler = LibrarySyncHandler(broadcast_fn=self.broadcast_fn)
        self.observer.schedule(handler, folder_str, recursive=True)
        self.observer.start()
        print(f"[Watcher] Successfully watching: {folder_str}")

    def recluster_all_faces(self):
        """Runs agglomerative cosine clustering across all face embeddings in SQLite."""
        conn = get_db()
        cursor = conn.cursor()
        rows = cursor.execute(
            "SELECT id, asset_id, confidence, embedding_blob FROM faces WHERE embedding_blob IS NOT NULL ORDER BY confidence DESC"
        ).fetchall()

        if not rows:
            conn.close()
            return

        self._update_progress(True, "Clustering People", 0, len(rows), "Grouping faces by identity")

        # Snapshot custom named people centroids so re-clustering never destroys user-assigned names
        named_centroids: List[tuple] = []
        named_people = cursor.execute(
            "SELECT id, name FROM people WHERE name NOT GLOB 'Person [0-9]*'"
        ).fetchall()
        for np_row in named_people:
            f_vecs = cursor.execute(
                "SELECT embedding_blob FROM faces WHERE person_id = ? AND embedding_blob IS NOT NULL",
                (np_row["id"],),
            ).fetchall()
            if f_vecs:
                c_vec = np.mean([np.frombuffer(r["embedding_blob"], dtype=np.float32) for r in f_vecs], axis=0)
                c_vec = c_vec / (np.linalg.norm(c_vec) + 1e-8)
                named_centroids.append((np_row["name"], c_vec))

        vecs = np.stack([np.frombuffer(r["embedding_blob"], dtype=np.float32) for r in rows])
        threshold = float(get_settings().get("face_threshold", 0.42))
        clusters = cluster_faces_agglomerative(vecs, threshold=threshold)

        cursor.execute("DELETE FROM people")
        cursor.execute("UPDATE faces SET person_id = NULL")

        used_names = set()
        for idx, comp in enumerate(clusters):
            person_id = str(uuid.uuid4())[:8]
            lead_row = rows[comp[0]]
            comp_centroid = np.mean(vecs[comp], axis=0)
            comp_centroid = comp_centroid / (np.linalg.norm(comp_centroid) + 1e-8)

            # Match against preserved custom names
            name = f"Person {idx + 1}"
            best_sim = 0.45
            best_name = None
            for cand_name, cand_vec in named_centroids:
                if cand_name in used_names:
                    continue
                sim = float(np.dot(comp_centroid, cand_vec))
                if sim > best_sim:
                    best_sim = sim
                    best_name = cand_name
            if best_name:
                name = best_name
                used_names.add(best_name)

            cursor.execute(
                "INSERT INTO people (id, name, kind, cover_face_id) VALUES (?, ?, 'person', ?)",
                (person_id, name, lead_row["id"]),
            )
            for face_idx in comp:
                cursor.execute("UPDATE faces SET person_id = ? WHERE id = ?", (person_id, rows[face_idx]["id"]))

        conn.commit()
        conn.close()
        self._update_progress(False, "Idle", len(rows), len(rows), f"Clustered into {len(clusters)} people")
        print(f"[FaceCluster] Grouped {len(rows)} faces into {len(clusters)} distinct people.")

    def backfill_v2(self):
        """
        One-time migration for any assets at pipeline_version < PIPELINE_VERSION.
        Upgrades existing library to SCRFD-10G + ArcFace-R50 faces and SigLIP embeddings,
        then marks pipeline_version = PIPELINE_VERSION so future restarts skip them completely.
        """
        conn = get_db()
        cursor = conn.cursor()
        rows = cursor.execute(
            """
            SELECT a.id, p.path FROM assets a
            JOIN asset_paths p ON a.id = p.asset_id
            WHERE a.media_type = 'photo' AND (a.pipeline_version IS NULL OR a.pipeline_version < ?)
            """,
            (PIPELINE_VERSION,),
        ).fetchall()
        conn.close()

        # Also backfill any existing videos missing keyframe thumbnails / SigLIP embeddings
        video_rows = get_db().execute(
            """
            SELECT a.id, p.path FROM assets a
            JOIN asset_paths p ON a.id = p.asset_id
            WHERE a.media_type = 'video' AND a.embedding_blob IS NULL
            """
        ).fetchall()
        if video_rows:
            vconn = get_db()
            for idx_v, vr in enumerate(video_rows, start=1):
                if self._cancel_event.is_set():
                    vconn.close()
                    return
                vpath = Path(vr["path"])
                if not vpath.exists():
                    continue
                self._update_progress(True, "Indexing Video Keyframes", idx_v, len(video_rows), vpath.name)
                w, h, dur = generate_video_thumbnails(vpath, vr["id"])
                thumb_lg = THUMBNAIL_DIR / f"{vr['id']}_large.webp"
                if thumb_lg.exists() and ai_engine.is_ready:
                    vec = ai_engine.encode_image(thumb_lg)
                    if np.linalg.norm(vec) > 0:
                        cat, cap, tags = ai_engine.analyze_image_semantics(vec)
                        vconn.execute(
                            """
                            UPDATE assets SET width=?, height=?, duration=?, ai_category=?, ai_caption=?, ai_tags_json=?, embedding_blob=?
                            WHERE id=?
                            """,
                            (w, h, dur, cat, cap, json.dumps(tags), vec.tobytes(), vr["id"]),
                        )
                else:
                    vconn.execute("UPDATE assets SET width=?, height=?, duration=? WHERE id=?", (w, h, dur, vr["id"]))
            vconn.commit()
            vconn.close()
            self._update_progress(False, "Idle", len(video_rows), len(video_rows), "Videos indexed")

        total = len(rows)
        if total == 0:
            return

        print(f"[Upgrade v{PIPELINE_VERSION}] Upgrading {total} photos to SigLIP + Buffalo_L...")
        gen = self._generation
        conn = get_db()
        cursor = conn.cursor()

        for i, row in enumerate(rows, start=1):
            if self._cancel_event.is_set() or gen != self._generation:
                conn.close()
                print("[Upgrade] Cancelled due to reset/folder change.")
                return
            fpath = Path(row["path"])
            if not fpath.exists():
                continue

            self._update_progress(
                True,
                "Upgrading AI Models (SigLIP + ArcFace)",
                i,
                total,
                fpath.name,
            )

            # 1. SigLIP Semantic Embedding & Caption
            if ai_engine.is_ready:
                vec = ai_engine.encode_image(fpath)
                if np.linalg.norm(vec) > 0:
                    ai_category, ai_caption, ai_tags = ai_engine.analyze_image_semantics(vec)
                    cursor.execute(
                        """
                        UPDATE assets
                        SET ai_category = ?, ai_caption = ?, ai_tags_json = ?, embedding_blob = ?, pipeline_version = ?
                        WHERE id = ?
                        """,
                        (ai_category, ai_caption, json.dumps(ai_tags), vec.tobytes(), PIPELINE_VERSION, row["id"]),
                    )

            # 2. SCRFD-10G + 5-Point Umeyama + ArcFace-R50
            if face_detector.det_session is not None:
                cursor.execute("DELETE FROM faces WHERE asset_id = ?", (row["id"],))
                detected = face_detector.detect_faces(fpath)
                for face in detected:
                    emb = face.get("embedding")
                    emb_blob = emb.tobytes() if emb is not None else None
                    cursor.execute(
                        """
                        INSERT OR REPLACE INTO faces (id, asset_id, box_json, confidence, person_id, embedding_blob)
                        VALUES (?, ?, ?, ?, NULL, ?)
                        """,
                        (face["id"], row["id"], json.dumps(face["box"]), face["confidence"], emb_blob),
                    )

            if i % 15 == 0:
                conn.commit()

        conn.commit()
        conn.close()

        # 3. Cluster all faces cleanly at once
        self.recluster_all_faces()
        if self.broadcast_fn:
            self.broadcast_fn({"type": "AI_BACKFILL_COMPLETE", "processed": total})

    def _initial_crawl(self, root_path: Path, force_recheck: bool = False):
        if self._is_scanning:
            return
        self._is_scanning = True

        try:
            self._update_progress(True, "Scanning Folder", 0, 0, str(root_path.name))
            all_files: List[Path] = []
            for root, _, files in os.walk(root_path):
                for f in files:
                    ext = Path(f).suffix.lower()
                    if ext in SUPPORTED_IMAGE_EXTS or ext in SUPPORTED_VIDEO_EXTS:
                        all_files.append(Path(root) / f)

            # Batch-check SQLite so unchanged files are skipped in <1ms total!
            conn = get_db()
            existing = {}
            for r in conn.execute(
                """
                SELECT p.path, p.file_size, p.mtime, a.status, a.media_type, a.pipeline_version,
                       a.embedding_blob IS NOT NULL as has_emb
                FROM asset_paths p
                JOIN assets a ON p.asset_id = a.id
                """
            ).fetchall():
                existing[r["path"]] = r
            conn.close()

            pending_files: List[Path] = []
            for fpath in all_files:
                if force_recheck:
                    pending_files.append(fpath)
                    continue
                p_str = str(fpath.resolve())
                rec = existing.get(p_str)
                if not rec:
                    pending_files.append(fpath)
                    continue
                try:
                    st = fpath.stat()
                    if (
                        rec["status"] != "READY"
                        or (rec["pipeline_version"] or 1) < PIPELINE_VERSION
                        or rec["file_size"] != st.st_size
                        or abs(rec["mtime"] - st.st_mtime) >= 0.05
                        or (rec["media_type"] == "photo" and not rec["has_emb"])
                    ):
                        pending_files.append(fpath)
                except Exception:
                    pending_files.append(fpath)

            if not pending_files:
                print(f"[Crawler] All {len(all_files)} files already indexed (v{PIPELINE_VERSION}). Zero redundant work.")
                self._update_progress(False, "Idle", len(all_files), len(all_files), "Up to date")
                return

            print(f"[Crawler] Processing {len(pending_files)} new/changed files (skipping {len(all_files) - len(pending_files)} already indexed)...")
            handler = LibrarySyncHandler(broadcast_fn=self.broadcast_fn)
            total = len(pending_files)
            gen = self._generation
            for idx, fpath in enumerate(pending_files, start=1):
                if self._cancel_event.is_set() or gen != self._generation:
                    print("[Crawler] Cancelled due to reset/folder change.")
                    return
                self._update_progress(True, "Indexing Media & AI", idx, total, fpath.name)
                handler._index_file(fpath, skip_if_unchanged=not force_recheck)

            if self._cancel_event.is_set() or gen != self._generation:
                return

            if len(pending_files) > 0:
                self.recluster_all_faces()

            self._update_progress(False, "Idle", total, total, "Sync complete")
            print(f"[Crawler] Finished crawl. Processed {total} media items.")
        finally:
            self._is_scanning = False
