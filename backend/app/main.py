from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from backend.app.api.routes import router, watcher_service
from backend.app.core.db import init_db

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: ensure SQLite tables and launch watcher on existing directory if set
    init_db()
    watcher_service.start()
    yield
    # Shutdown
    if watcher_service.observer:
        watcher_service.observer.stop()

app = FastAPI(title="MEMORA Core Engine", version="1.0.0", lifespan=lifespan)

# Allow CORS for local desktop & TV clients
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8000, reload=True)
