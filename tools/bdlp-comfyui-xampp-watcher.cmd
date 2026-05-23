@echo off
setlocal
cd /d "%~dp0.."
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%CD%\tools\bdlp-comfyui-xampp-watcher.ps1"
