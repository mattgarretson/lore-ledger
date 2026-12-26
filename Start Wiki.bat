@echo off
title Lore Ledger
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js isn't installed. Get it from https://nodejs.org and try again.
  pause
  exit /b 1
)

if not exist node_modules (
  echo First run: installing what the wiki needs...
  call npm install --omit=dev
  if errorlevel 1 (
    pause
    exit /b 1
  )
)

node server.js --open %*
if errorlevel 1 pause
