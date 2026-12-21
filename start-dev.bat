@echo off
title Twitch Spotify Song Request System
echo Starting Backend (http://127.0.0.1:8787) and Frontend (http://localhost:5173)...
cd /d "%~dp0"
if not exist "backend\.env" (
  echo [ERROR] backend\.env not found! Copy backend\.env.example to backend\.env and configure your credentials.
  pause
  exit /b 1
)
npm run dev
pause

