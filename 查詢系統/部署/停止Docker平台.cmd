@echo off
chcp 65001 >nul
cd /d "%~dp0"
docker compose -f docker-compose.platform.yml down
echo Stopped. The database container med-search-mongo is left running.
pause
