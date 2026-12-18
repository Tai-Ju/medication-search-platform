@echo off
chcp 65001 >nul
title MedicationPlatform 8603
node "%~dp0start-platform.js"
echo.
echo Platform stopped. Press any key to close.
pause >nul
