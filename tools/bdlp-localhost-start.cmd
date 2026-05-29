@echo off
setlocal
cd /d "%~dp0.."

set "HOST=0.0.0.0"
set "PORT=4321"

call tools\bdlp-xampp-start.cmd >> ".codex-astro-localhost.log" 2>> ".codex-astro-localhost.err"
