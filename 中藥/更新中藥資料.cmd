@echo off
chcp 65001 >nul
cd /d "%~dp0..\藥物字典"
py -3 update_tcm.py %*
if errorlevel 9009 python update_tcm.py %*
pause
