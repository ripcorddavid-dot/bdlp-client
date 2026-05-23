@echo off
setlocal
cd /d "%~dp0.."
set "BDLP_COMFYUI_ARGS=--lowvram"
call "%CD%\tools\ai-video-start-comfyui.cmd"
