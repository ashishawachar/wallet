# AI Wallet - one-command launcher
# Usage:  .\start.ps1        (or double-click start.bat)
$root = Split-Path -Parent $MyInvocation.MyCommand.Path

Write-Host "Starting AI Wallet..." -ForegroundColor Green

# backend API - FastAPI on :8000 (seeds demo user on first run)
Start-Process powershell -ArgumentList @(
  "-NoExit", "-Command",
  "cd '$root\backend'; Write-Host 'Backend at http://localhost:8000  (docs: /docs)' -ForegroundColor Cyan; .\.venv\Scripts\uvicorn app.main:app --reload --port 8000"
)

# frontend - Next.js on :3000
Start-Process powershell -ArgumentList @(
  "-NoExit", "-Command",
  "cd '$root\frontend'; Write-Host 'Frontend at http://localhost:3000' -ForegroundColor Cyan; npx next dev -p 3000"
)

Write-Host ""
Write-Host "  App:      http://localhost:3000" -ForegroundColor Yellow
Write-Host "  API docs: http://localhost:8000/docs" -ForegroundColor Yellow
Write-Host "  Login:    demo@aiwallet.app / demo1234" -ForegroundColor Yellow
Write-Host ""
Write-Host "Waiting for the app to come up..." -ForegroundColor DarkGray

$up = $false
for ($i = 0; $i -lt 45; $i++) {
  try {
    Invoke-WebRequest http://localhost:3000 -UseBasicParsing -TimeoutSec 3 | Out-Null
    $up = $true; break
  } catch { Start-Sleep 2 }
}
if ($up) { Start-Process "http://localhost:3000" } else {
  Write-Host "Still starting - check the two windows that opened." -ForegroundColor DarkYellow
}
