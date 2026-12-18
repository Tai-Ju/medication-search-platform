@echo off
chcp 65001 >nul
cd /d "%~dp0"
rem After editing backend code or rebuilding the frontend, restart to apply. Also refreshes the LAN IP.
node "%~dp0detect-ip.js"
docker update --restart always med-search-mongo >nul
docker compose -f docker-compose.platform.yml up -d --force-recreate
docker logs --tail 20 medication-platform
pause
