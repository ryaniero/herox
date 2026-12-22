@echo off
cd /d "%~dp0"
if not exist .env (copy .env.example .env >nul & echo Fill in DISPATCH_PASSWORD in .env, save it, then run this again. & notepad .env & exit /b)
if not exist node_modules call npm ci --omit=dev
start "" http://localhost:3000
node server.js
pause
