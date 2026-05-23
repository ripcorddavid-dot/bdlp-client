@echo off
setlocal
cd /d "%~dp0.."

set "BDLP_COMFYUI_ROOT=%CD%\ai-video-worker\ComfyUI-master"
set "BDLP_COMFYUI_PY=%CD%\ai-video-worker\.venv\Scripts\python.exe"

if not exist "%BDLP_COMFYUI_PY%" (
	echo Missing AI video Python environment.
	echo Expected: %BDLP_COMFYUI_PY%
	exit /b 1
)

if not exist "%BDLP_COMFYUI_ROOT%\main.py" (
	echo Missing ComfyUI checkout.
	echo Expected: %BDLP_COMFYUI_ROOT%
	exit /b 1
)

echo Starting ComfyUI at http://127.0.0.1:8188
pushd "%BDLP_COMFYUI_ROOT%"
"%BDLP_COMFYUI_PY%" main.py --listen 127.0.0.1 --port 8188 %BDLP_COMFYUI_ARGS%
popd
