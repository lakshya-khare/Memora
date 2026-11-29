# Launch MEMORA Full-Stack (First-Run Auto-Setup + Backend + UI)
if (-not (Test-Path "backend\.venv\Scripts\python.exe")) {
    Write-Host "[First-Run Setup] Creating Python venv and installing dependencies..." -ForegroundColor Yellow
    python -m venv backend\.venv
    backend\.venv\Scripts\pip.exe install -r backend\requirements.txt
}

if (-not (Test-Path "frontend\node_modules")) {
    Write-Host "[First-Run Setup] Installing frontend dependencies..." -ForegroundColor Yellow
    Push-Location frontend
    npm install
    Pop-Location
}

Write-Host "[Setup] Checking local AI models..." -ForegroundColor Cyan
backend\.venv\Scripts\python.exe -m backend.setup_models

Write-Host "Launching MEMORA Core Backend..." -ForegroundColor Cyan
$backendProc = Start-Process -FilePath "backend\.venv\Scripts\python.exe" -ArgumentList "-m", "uvicorn", "backend.app.main:app", "--host", "127.0.0.1", "--port", "8000" -PassThru -WindowStyle Hidden

Start-Sleep -Seconds 2

Write-Host "Launching MEMORA Apple Infotainment UI..." -ForegroundColor Cyan
Set-Location -Path "frontend"
Start-Process -FilePath "cmd.exe" -ArgumentList "/c", "npm run dev" -WindowStyle Hidden

Start-Sleep -Seconds 2
Start-Process "http://localhost:5173"

Write-Host "MEMORA is live at http://localhost:5173" -ForegroundColor Green
Write-Host "Backend API running on http://127.0.0.1:8000" -ForegroundColor Green
