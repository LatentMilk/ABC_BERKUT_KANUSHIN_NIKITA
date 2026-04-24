@echo off
setlocal
echo Starting project bootstrap for HR...
powershell -ExecutionPolicy Bypass -NoProfile -File "%~dp0hr_bootstrap.ps1"
if %errorlevel% neq 0 (
  echo.
  echo Bootstrap failed with code %errorlevel%.
  pause
  exit /b %errorlevel%
)
echo.
echo Done. Frontend: http://localhost:5173
echo Backend API: http://localhost:8000/api
pause
