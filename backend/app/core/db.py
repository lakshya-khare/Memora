import sqlite3
import json
from datetime import datetime
from typing import Optional, Dict, Any, List
from backend.app.core.config import DB_PATH

def get_db():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False, timeout=30.0)
    conn.row_factory = sqlite3.Row
    # Enable WAL mode for high concurrency
    conn.execute("PRAGMA journal_mode = WAL;")
    conn.execute("PRAGMA synchronous = NORMAL;")
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn

def init_db():
    conn = get_db()
    cursor = conn.cursor()

    cursor.executescript("""
    -- 1. Library Roots
    CREATE TABLE IF NOT EXISTS library_roots (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        path TEXT UNIQUE NOT NULL,
        mode TEXT DEFAULT 'watch',
        online INTEGER DEFAULT 1,
        last_full_scan TEXT,
        created_at TEXT DEFAULT (datetime('now'))
    );

    -- 2. Core Assets (Content-addressed by hash)
    CREATE TABLE IF NOT EXISTS assets (
        id TEXT PRIMARY KEY,               -- SHA-256 or xxHash identifier
        content_hash TEXT UNIQUE NOT NULL,
        mime_type TEXT NOT NULL,
        media_type TEXT NOT NULL,           -- 'photo' or 'video'
        width INTEGER,
        height INTEGER,
        duration REAL,
        taken_at TEXT,                     -- ISO timestamp
        year INTEGER,
        month INTEGER,
        day INTEGER,
        lat REAL,
        lon REAL,
        place_name TEXT,
        camera_make TEXT,
        camera_model TEXT,
        iso INTEGER,
        focal_length REAL,
        f_number REAL,
        exposure_time TEXT,
        is_favorite INTEGER DEFAULT 0,
        status TEXT DEFAULT 'READY',        -- 'DISCOVERED', 'METADATA_READY', 'READY', 'MISSING'
        pipeline_version INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now'))
    );

    -- 3. Asset Paths (Decouples disk location from asset identity)
    CREATE TABLE IF NOT EXISTS asset_paths (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        asset_id TEXT NOT NULL,
        path TEXT UNIQUE NOT NULL,
        file_size INTEGER NOT NULL,
        mtime REAL NOT NULL,
        is_primary INTEGER DEFAULT 1,
        last_seen TEXT DEFAULT (datetime('now')),
        FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    );

    -- 4. People & Pets
    CREATE TABLE IF NOT EXISTS people (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT DEFAULT 'person',        -- 'person' or 'pet'
        is_me INTEGER DEFAULT 0,
        cover_face_id TEXT,
        created_at TEXT DEFAULT (datetime('now'))
    );

    -- 5. Detected Faces
    CREATE TABLE IF NOT EXISTS faces (
        id TEXT PRIMARY KEY,
        asset_id TEXT NOT NULL,
        box_json TEXT NOT NULL,             -- [x1, y1, x2, y2]
        confidence REAL,
        person_id TEXT,
        embedding_blob BLOB,
        FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE,
        FOREIGN KEY (person_id) REFERENCES people(id) ON DELETE SET NULL
    );

    -- 6. Albums (Trips, Events, Places, Custom)
    CREATE TABLE IF NOT EXISTS albums (
        id TEXT PRIMARY KEY,
        type TEXT NOT NULL,                -- 'trip', 'place', 'event', 'custom'
        title TEXT NOT NULL,
        subtitle TEXT,
        date_start TEXT,
        date_end TEXT,
        cover_asset_id TEXT,
        auto INTEGER DEFAULT 1,
        created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS album_assets (
        album_id TEXT NOT NULL,
        asset_id TEXT NOT NULL,
        sort_order INTEGER DEFAULT 0,
        PRIMARY KEY (album_id, asset_id),
        FOREIGN KEY (album_id) REFERENCES albums(id) ON DELETE CASCADE,
        FOREIGN KEY (asset_id) REFERENCES assets(id) ON DELETE CASCADE
    );

    -- 7. App Settings Key-Value
    CREATE TABLE IF NOT EXISTS app_settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
    );

    -- Indices for millisecond query response
    CREATE INDEX IF NOT EXISTS idx_assets_taken_at ON assets(taken_at DESC);
    CREATE INDEX IF NOT EXISTS idx_assets_year_month ON assets(year, month);
    CREATE INDEX IF NOT EXISTS idx_asset_paths_path ON asset_paths(path);
    CREATE INDEX IF NOT EXISTS idx_asset_paths_asset_id ON asset_paths(asset_id);
    """)

    # Safe incremental schema migrations for AI Captioning, Categorization & CLIP Embeddings
    existing_cols = {row["name"] for row in cursor.execute("PRAGMA table_info(assets)").fetchall()}
    migrations = [
        ("ai_caption", "TEXT"),
        ("ai_category", "TEXT"),
        ("ai_tags_json", "TEXT"),
        ("embedding_blob", "BLOB"),
    ]
    for col_name, col_type in migrations:
        if col_name not in existing_cols:
            cursor.execute(f"ALTER TABLE assets ADD COLUMN {col_name} {col_type}")

    conn.commit()
    conn.close()

# Auto-initialize on module load
init_db()

DEFAULT_SETTINGS: Dict[str, Any] = {
    "auto_albums": True,
    "face_threshold": 0.42,
    "hide_singleton_faces": True,
    "search_precision": "balanced",  # 'strict' | 'balanced' | 'broad'
    "strictly_offline": True,
}


def get_settings() -> Dict[str, Any]:
    conn = get_db()
    rows = conn.execute("SELECT key, value FROM app_settings").fetchall()
    conn.close()
    result = dict(DEFAULT_SETTINGS)
    for r in rows:
        try:
            result[r["key"]] = json.loads(r["value"])
        except Exception:
            result[r["key"]] = r["value"]
    return result


def save_settings(updates: Dict[str, Any]) -> Dict[str, Any]:
    conn = get_db()
    cursor = conn.cursor()
    for k, v in updates.items():
        if k in DEFAULT_SETTINGS:
            cursor.execute(
                "INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?)",
                (k, json.dumps(v)),
            )
    conn.commit()
    conn.close()
    return get_settings()
