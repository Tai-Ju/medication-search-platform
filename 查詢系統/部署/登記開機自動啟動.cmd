@echo off
chcp 65001 >nul
schtasks /Create /F /SC ONLOGON /TN "MedicationPlatformAutoStart" /TR "\"%~dp0啟動用藥查詢平台.cmd\""
echo.
echo Registered. Cancel: schtasks /Delete /TN MedicationPlatformAutoStart /F
pause
