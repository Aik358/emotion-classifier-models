@echo off
chcp 65001 >nul
setlocal
title Emotion Classifier - Local Model Setup

if not exist "%~dp0scripts\Initialize-Local.ps1" (
    echo.
    echo   [ERROR] Initialization script is missing.
    echo   Expected: "%~dp0scripts\Initialize-Local.ps1"
    echo.
    pause
    exit /b 2
)

powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\Initialize-Local.ps1" %*
set "INIT_RESULT=%ERRORLEVEL%"

echo.
if not "%INIT_RESULT%"=="0" echo   Initialization stopped with exit code %INIT_RESULT%.
echo   This window will remain open so you can review the initialization output.
pause >nul
exit /b %INIT_RESULT%
