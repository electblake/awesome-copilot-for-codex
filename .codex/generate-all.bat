@echo off
setlocal

set "SCRIPT_DIR=%~dp0"

node "%SCRIPT_DIR%scripts\generate-codex-plugins.mjs"
if errorlevel 1 exit /b %errorlevel%

node "%SCRIPT_DIR%scripts\generate-codex-skills.mjs"
if errorlevel 1 exit /b %errorlevel%

node "%SCRIPT_DIR%scripts\generate-codex-marketplace.mjs"
if errorlevel 1 exit /b %errorlevel%
