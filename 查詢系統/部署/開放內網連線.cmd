@echo off
chcp 65001 >nul
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
netsh advfirewall firewall delete rule name="MedicationPlatform TCP 8603" >nul 2>&1
netsh advfirewall firewall add rule name="MedicationPlatform TCP 8603" dir=in action=allow protocol=TCP localport=8603 profile=domain,private
echo.
echo Done: TCP 8603 open for Domain and Private networks.
echo If your network shows Public below, ask IT to set it to Private/Domain.
powershell -NoProfile -Command "Get-NetConnectionProfile | Format-Table Name,NetworkCategory"
pause
