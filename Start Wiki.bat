@echo off
title Lore Ledger
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)

rem esbuild is the newest thing the wiki needs, so a copy installed before it is brought up to date too.
if not exist node_modules\esbuild (
  echo Installing what the wiki needs...
  call npm install --omit=dev
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

node server.js --open %*
if errorlevel 1 pause
