@echo off
setlocal
cd /d "%~dp0.."

set "ASTRO_TELEMETRY_DISABLED=1"
if not defined XDG_CONFIG_HOME set "XDG_CONFIG_HOME=%CD%\.codex-tmp\astro-config"
if not defined BDLP_VITE_CACHE_DIR set "BDLP_VITE_CACHE_DIR=%CD%\.codex-tmp\vite-cache"
if /i "%~1"=="build" set "BDLP_VITE_CACHE_DIR=%CD%\.codex-tmp\vite-cache-build"
if /i "%~1"=="dev" set "BDLP_VITE_CACHE_DIR=%CD%\.codex-tmp\vite-cache-dev-live"

"%CD%\tools\node.cmd" node_modules\astro\bin\astro.mjs %*
