Write-Host "=========================================" -ForegroundColor Cyan
Write-Host "         verifiED Platform Launch        " -ForegroundColor Cyan
Write-Host "=========================================" -ForegroundColor Cyan
Write-Host ""

$baseDir = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)

# 1. Start Backend in new window
Write-Host "[1/2] Starting Backend (FastAPI on port 8000)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$baseDir\backend'; .\venv\Scripts\python -m uvicorn app.main:app --reload --port 8000"

# 2. Start Frontend in new window
Write-Host "[2/2] Starting Frontend (Vite on port 5173)..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$baseDir\frontend'; npm run dev"

Write-Host ""
Write-Host "Both services are launching in separate windows!" -ForegroundColor Yellow
Write-Host "Frontend URL : http://localhost:5173" -ForegroundColor Cyan
Write-Host "Backend API  : http://localhost:8000/docs" -ForegroundColor Cyan
Write-Host ""
Write-Host "Demo Credentials for testing:" -ForegroundColor White
Write-Host "  Admin   : admin@demo.com / Admin@123"
Write-Host "  Faculty : faculty1@demo.com / Faculty@123"
Write-Host "  Student : student1@demo.com / Student@123"
Write-Host ""
