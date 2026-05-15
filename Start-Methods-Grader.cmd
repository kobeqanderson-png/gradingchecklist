@echo off
cd /d "%~dp0"
set "NODE_EXE=node"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on PATH.
  echo Install Node.js from https://nodejs.org and then run this script again.
  pause
  exit /b 1
)
echo Starting PSYC.314 Methods Grader...
echo Open http://localhost:8765 in your browser.
start "" "http://localhost:8765"
"%NODE_EXE%" server.js
pause
