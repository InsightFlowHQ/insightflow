@echo off
title InsightFlow
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo InsightFlow needs Node.js 24.12 or newer. Install it from https://nodejs.org and try again.
  pause
  exit /b 1
)
if not exist node_modules (
  echo Installing InsightFlow for the first time. This takes a minute...
  call npm ci --ignore-scripts --no-fund --no-audit
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
node start.js
if errorlevel 1 pause
