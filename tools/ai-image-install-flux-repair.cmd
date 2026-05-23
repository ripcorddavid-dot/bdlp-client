@echo off
setlocal
cd /d "%~dp0.."

set "BDLP_COMFYUI_ROOT=%CD%\ai-video-worker\ComfyUI-master"
set "BDLP_COMFYUI_PY=%CD%\ai-video-worker\.venv\Scripts\python.exe"
set "BDLP_NODE=%CD%\tools\node.cmd"
set "BDLP_CUSTOM_NODES=%BDLP_COMFYUI_ROOT%\custom_nodes"
set "BDLP_MODELS=%BDLP_COMFYUI_ROOT%\models"
set "BDLP_DOWNLOAD_CONCURRENCY=8"
set "HTTP_PROXY="
set "HTTPS_PROXY="
set "ALL_PROXY="

if not exist "%BDLP_COMFYUI_ROOT%\main.py" (
	echo Missing ComfyUI checkout.
	echo Expected: %BDLP_COMFYUI_ROOT%
	exit /b 1
)

if not exist "%BDLP_COMFYUI_PY%" (
	echo Missing AI image Python environment.
	echo Expected: %BDLP_COMFYUI_PY%
	exit /b 1
)

if not exist "%BDLP_MODELS%\diffusion_models" mkdir "%BDLP_MODELS%\diffusion_models"
if not exist "%BDLP_MODELS%\controlnet" mkdir "%BDLP_MODELS%\controlnet"

echo Installing Flux ControlNet support for stronger composition control.
call "%CD%\tools\ai-image-install-flux-controlnet.cmd"
if errorlevel 1 exit /b %errorlevel%

echo Installing Flux Fill model for inpainting and repair workflows.
if not exist "%BDLP_MODELS%\diffusion_models\flux1-fill-dev.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=Flux Fill dev repair model"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Comfy-Org/flux1-dev/resolve/main/split_files/diffusion_models/flux1-fill-dev.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\diffusion_models\flux1-fill-dev.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file-parallel.mjs
	if errorlevel 1 exit /b %errorlevel%
) else (
	echo Flux Fill model already exists.
)

echo Flux repair install complete.
echo Fill model: %BDLP_MODELS%\diffusion_models\flux1-fill-dev.safetensors
echo ControlNet model: %BDLP_MODELS%\controlnet\FLUX.1-dev-ControlNet-Union-Pro-2.0.safetensors
echo Restart ComfyUI so any new nodes and models are loaded.
