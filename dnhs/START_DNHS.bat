@echo off
setlocal
cd /d "%~dp0"

if not exist .env (
  copy .env.example .env >nul
)

set "NODE_EXE="
set "NPM_CMD="

where node >nul 2>nul
if %errorlevel%==0 (
  for /f "delims=" %%i in ('where node') do (
    set "NODE_EXE=%%i"
    goto :found_node
  )
)

if exist "%LOCALAPPDATA%\nvm\v20.18.0\node.exe" (
  set "NODE_EXE=%LOCALAPPDATA%\nvm\v20.18.0\node.exe"
  set "NPM_CMD=%LOCALAPPDATA%\nvm\v20.18.0\npm.cmd"
  goto :found_node
)

for /f "delims=" %%i in ('dir /b /ad "%LOCALAPPDATA%\nvm\v*" 2^>nul') do (
  if exist "%LOCALAPPDATA%\nvm\%%i\node.exe" (
    set "NODE_EXE=%LOCALAPPDATA%\nvm\%%i\node.exe"
    set "NPM_CMD=%LOCALAPPDATA%\nvm\%%i\npm.cmd"
  )
)

:found_node
if "%NODE_EXE%"=="" (
  echo Node.js not found. Install Node or NVM first.
  pause
  exit /b 1
)

if "%NPM_CMD%"=="" (
  where npm >nul 2>nul
  if %errorlevel%==0 (
    for /f "delims=" %%i in ('where npm') do (
      set "NPM_CMD=%%i"
      goto :found_npm
    )
  )
)

:found_npm
if "%NPM_CMD%"=="" (
  echo npm not found.
  pause
  exit /b 1
)

if not exist node_modules (
  echo Installing dependencies...
  call "%NPM_CMD%" install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

if not exist dnhs.db (
  echo Seeding demo data...
  "%NODE_EXE%" src\seed.js
)

start "" http://localhost:4000
"%NODE_EXE%" src\app.js
