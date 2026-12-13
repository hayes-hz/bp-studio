# -*- coding: utf-8 -*-
"""生成 Windows 启动脚本（纯 ASCII + CRLF）"""
content = """@echo off
cd /d "%~dp0"
where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js not found. Please install Node.js 18 or newer.
  pause
  exit /b 1
)
echo Starting BP Studio on http://localhost:9381 ...
start "bp-open" /min cmd /c "timeout /t 3 >nul & explorer http://localhost:9381"
node server\\index.js
echo.
echo Server stopped. Press any key to close.
pause >nul
"""
p = "启动.cmd"
data = content.replace("\r\n", "\n").replace("\n", "\r\n").encode("ascii")
open(p, "wb").write(data)
raw = open(p, "rb").read()
print("bytes", len(raw), "CRLF", raw.count(b"\r\n"),
      "loneLF", raw.count(b"\n") - raw.count(b"\r\n"),
      "nonascii", sum(1 for b in raw if b > 127))
