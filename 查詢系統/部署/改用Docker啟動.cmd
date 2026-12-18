@echo off
chcp 65001 >nul
title MedicationPlatform Docker setup
cd /d "%~dp0"
echo [1/6] Checking Docker Desktop...
docker info >nul 2>&1
if errorlevel 1 (
  echo Docker Desktop is not running. Open Docker Desktop, wait until it shows "running", then run this again.
  pause
  exit /b 1
)
echo [2/6] Removing the old window-based autostart task (if any)...
schtasks /Delete /TN MedicationPlatformAutoStart /F >nul 2>&1
echo [3/6] Connecting database container med-search-mongo...
docker start med-search-mongo >nul
docker network create medplatform >nul 2>&1
docker network connect medplatform med-search-mongo >nul 2>&1
docker update --restart always med-search-mongo >nul
echo [4/6] Detecting LAN IP...
node "%~dp0detect-ip.js"
echo [5/6] Building and starting container medication-platform (first time takes 3-10 minutes)...
docker compose -f docker-compose.platform.yml up -d --build
if errorlevel 1 (
  echo.
  echo Failed. If it says port 8603 is already allocated, close the old platform window first, then run this again.
  pause
  exit /b 1
)
echo [6/6] Waiting for the platform...
node -e "const n=require('net');let i=0;const t=()=>{const s=n.connect(8603,'127.0.0.1');s.on('connect',()=>{console.log('OK: http://localhost:8603/medication');process.exit(0)});s.on('error',()=>{if(++i>60){console.log('Not responding yet. Check: docker logs medication-platform');process.exit(1)}setTimeout(t,2000)})};t()"
echo.
echo Done. From now on the platform starts by itself whenever Docker Desktop is running.
echo In Docker Desktop: Settings - General - tick "Start Docker Desktop when you sign in".
pause
