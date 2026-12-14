@echo off
setlocal
cd /d "%~dp0"
echo ======================================
echo       PIET LAUNCHER - WINDOWS BUILD
echo ======================================
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden.
  echo Bitte Node.js 20 oder neuer installieren: https://nodejs.org/
  pause
  exit /b 1
)
where npm >nul 2>nul
if errorlevel 1 (
  echo npm wurde nicht gefunden. Bitte Node.js erneut installieren.
  pause
  exit /b 1
)
echo [1/3] Abhaengigkeiten installieren ...
call npm install
if errorlevel 1 goto error
echo.
echo [2/3] Windows-Installer erstellen ...
call npm run dist
if errorlevel 1 goto error
echo.
echo [3/3] Fertig!
echo Der Installer liegt im Ordner release.
explorer "%~dp0release"
pause
exit /b 0
:error
echo.
echo Der Vorgang ist fehlgeschlagen. Pruefe die Fehlermeldung oben.
pause
exit /b 1
