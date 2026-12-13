@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 18 or newer.
  pause
  exit /b 1
)
echo Starting BP Studio on http://localhost:9381 ...
start "bp-open" /min cmd /c "timeout /t 3 >nul & explorer http://localhost:9381"
node server\index.js
echo.
echo Server stopped. Press any key to close.
pause >nul
