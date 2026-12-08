@echo off
rem Installs or updates Constellation with a step-by-step window. Safe to run again.
title Constellation setup
if not exist "%~dp0tools\setup.ps1" (
  echo.
  echo  This file was opened from inside the ZIP. Windows only unpacked this one file.
  echo  Close this window, right-click the ZIP, choose "Extract All", then run
  echo  "Install Constellation.cmd" from the extracted folder.
  echo.
  pause
  exit /b 1
)
echo.
echo   Constellation setup is open in its own window.
echo   Leave this small window alone. It closes by itself when setup is finished.
echo.
powershell -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0tools\setup.ps1"
rem Any error from the setup window: fall back to the text installer, which does the same steps.
if errorlevel 1 (
  echo.
  echo   The setup window had a problem on this computer.
  echo   Details, if any, are in: %TEMP%\constellation-setup.log
  echo   Press a key to continue with the text version of the same steps.
  pause >nul
  powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools\install.ps1"
  echo.
  pause
)
