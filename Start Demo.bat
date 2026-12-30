@echo off
title Salt Choir - DEMO wiki
cd /d "%~dp0" || exit /b 1

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 24 or newer is required. Get it from https://nodejs.org/
  pause
  exit /b 1
)

rem esbuild is the newest thing the demo needs, so a copy installed before it is brought up to date too.
if not exist node_modules\esbuild (
  echo Installing what the demo needs...
  call npm ci --omit=dev
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

node dev/demo.js --open
if errorlevel 1 (
  pause
  exit /b 1
)
