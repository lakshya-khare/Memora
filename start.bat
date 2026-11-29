@echo off
echo Starting MEMORA Local Backend & Apple 1:1 Interface...

if not exist "backend\.venv\Scripts\python.exe" (
    echo [First-Run Setup] Creating Python virtual environment and installing dependencies...
    python -m venv backend\.venv
    backend\.venv\Scripts\pip install -r backend\requirements.txt
)

if not exist "frontend\node_modules" (
    echo [First-Run Setup] Installing frontend dependencies...
    cd frontend && call npm install && cd ..
)

echo [Setup] Checking local AI models...
backend\.venv\Scripts\python -m backend.setup_models

REM Start Backend
start "MEMORA Backend" cmd /k "backend\.venv\Scripts\python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000"

REM Wait 2 seconds for backend to start
timeout /t 2 /nobreak >nul

REM Start Frontend
start "MEMORA Frontend" cmd /k "cd frontend && npm run dev"

REM Open Browser
timeout /t 2 /nobreak >nul
start http://localhost:5173

echo MEMORA is running at http://localhost:5173
