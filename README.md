# MEMORA — Private Local AI Photo & Video Library

A local-first photo, video, and GIF organizer inspired by Apple Photos. Built to index large personal media libraries on-device with semantic search, face clustering, and smart event albums — with **zero cloud upload** by default.

![MEMORA Desktop UI](docs/screenshot.jpg)

---

## Highlights & Engineering Numbers

- **100% Local AI Pipeline**: Runs **Google SigLIP (768-dim)** vision/text embeddings for natural-language search and **InsightFace Buffalo_L** (**SCRFD-10G** + **ArcFace-R50**, **512-dim** embeddings) for face clustering directly on-device.
- **Hardware-Adaptive Inference**: Automatically selects **NVIDIA CUDA → Windows DirectML GPU → Multi-Core CPU** via ONNX Runtime.
- **Fast Media & Video Processing**: Generates **320px** grid thumbnails and **1280px** WebP previews; extracts video keyframes and durations via **PyAV (FFmpeg)**.
- **Zero-Rescan Persistence**: Uses **SQLite (WAL mode)** and file-size/mtime/hash checks so unchanged files are skipped on restart.
- **Scalable Search & UI**: Paginated semantic search up to **500 results** with adaptive Z-score relevance cutoff, **4 / 6 / 8-column** responsive grids, Dark & Light themes, and live **WebSocket** progress updates.

---

## Tech Stack — What Is Used, Where & For What

| Layer | Technology | Where Used | What It Does |
| :--- | :--- | :--- | :--- |
| **UI Framework** | **React 19 + TypeScript + Vite** | `frontend/src/` | Builds a fast, type-safe single-page desktop web app. |
| **Styling & Motion** | **Tailwind CSS + Framer Motion + Lucide** | `frontend/src/index.css`, `components/` | Implements Apple-style Liquid Glass surfaces, Dark/Light themes, and spring animations. |
| **Backend API** | **FastAPI + Uvicorn (Python)** | `backend/app/api/routes.py` | Exposes REST endpoints and real-time `/v1/events` WebSocket progress streams. |
| **Local Storage** | **SQLite (WAL Mode)** | `backend/app/core/db.py` | Persists assets, EXIF metadata, embeddings, face clusters, albums, and settings locally. |
| **Live File Sync** | **Watchdog** | `backend/app/services/watcher.py` | Monitors attached folders in the background and queues new/modified media automatically. |
| **Media & Video** | **Pillow + PyAV (FFmpeg)** | `backend/app/pipeline/metadata.py` | Reads EXIF/GPS tags, builds WebP thumbnails, and extracts video keyframes & duration. |
| **Face Recognition** | **InsightFace (SCRFD-10G + ArcFace-R50) + scikit-learn** | `backend/app/pipeline/face_engine.py` | Detects faces with 5-point alignment and clusters them into People using agglomerative clustering. |
| **Semantic Search** | **Google SigLIP + ONNX Runtime** | `backend/app/pipeline/models.py` | Enables natural-language search (e.g., `"beach sunset"`, `"celebration"`) and auto-tagging. |

---

## Key Features

- **Home & Places**: Hero Memory billboard, Recent Moments, On This Day Memories Slideshow, People & Pets, Interactive GPS Places map, Albums, and Categories.
- **Recents Timeline**: Chronological photo, video, and GIF grid with **Comfortable (4)**, **Compact (6)**, and **Dense (8)** views, **Favorites** / **Videos** filters, and multi-select batch actions.
- **Smart & Custom Albums**: Create/rename albums or run **Discover Smart Albums** to auto-group uncategorized mixed-folder events and trips.
- **Custom Media Viewer**: Liquid Glass video player, full-screen Lightbox with EXIF/AI inspector, and Memories Slideshow.
- **Privacy Controls**: Includes **Strictly Offline Processing** toggle (default ON) and **Dark / Light** UI mode in Settings.

---

## Quick Start

### Prerequisites
- **Python 3.11+** and **Node.js 18+**

### One-Click Setup & Run (Windows)
Clone the repo and run either script — **first run automatically installs Python/Node packages and downloads the local AI models (~958 MB) once**, then runs offline:
```bat
start.bat
```
Or via PowerShell:
```powershell
.\run.ps1
```
Then open **http://localhost:5173**, go to **Settings → Import Settings**, and select your media folder.

*(You can also run `backend\.venv\Scripts\python -m backend.setup_models` manually anytime, or click **Download AI Models** inside **Settings → AI & Search Settings**.)*
