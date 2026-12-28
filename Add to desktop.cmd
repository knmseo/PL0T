@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo PL0T needs Node.js. Get it from https://nodejs.org, then run this again.
  pause
  exit /b 1
)
node desktop\shortcut.js
pause
