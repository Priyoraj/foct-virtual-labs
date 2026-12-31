@echo off
rem FoCT Virtual Labs - start the lab web server (Windows).
rem Students then open the address printed below in Chrome or Edge.
title FoCT Virtual Labs server
cd /d "%~dp0"

rem Run it to see that it is there: Windows has a "python" that only opens the Microsoft Store.
set PY=
call python -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul && set "PY=python"
if not defined PY call py -3 -c "import sys; sys.exit(sys.version_info < (3, 8))" >nul 2>nul && set "PY=py -3"
if not defined PY (
  echo Python 3.8 or newer is required. Install it from https://www.python.org/downloads/
  echo and tick "Add python.exe to PATH" during installation.
  pause
  exit /b 1
)

if not exist "web\runtimes\pyodide\pyodide.mjs" (
  echo The lab runtimes are not installed yet. Downloading them now ^(about 1.6 GB, needs internet once^)...
  call %PY% tools\setup.py
  if errorlevel 1 (
    echo Setup failed. Check the internet connection and run start-server.bat again.
    pause
    exit /b 1
  )
)

rem Add  --https  below to also serve secure mode on port 8443 (see Help > Secure mode).
call %PY% server\serve.py %*
pause
