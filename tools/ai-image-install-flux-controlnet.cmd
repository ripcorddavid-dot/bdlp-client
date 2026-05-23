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
	echo Missing AI video Python environment.
	echo Expected: %BDLP_COMFYUI_PY%
	exit /b 1
)

if not exist "%BDLP_MODELS%\controlnet" mkdir "%BDLP_MODELS%\controlnet"

echo Installing ComfyUI ControlNet auxiliary preprocessors.
if not exist "%BDLP_CUSTOM_NODES%\comfyui_controlnet_aux\.git" (
	git clone --depth 1 https://github.com/Fannovel16/comfyui_controlnet_aux.git "%BDLP_CUSTOM_NODES%\comfyui_controlnet_aux"
	if errorlevel 1 exit /b %errorlevel%
) else (
	git -C "%BDLP_CUSTOM_NODES%\comfyui_controlnet_aux" pull --ff-only
	if errorlevel 1 exit /b %errorlevel%
)

if exist "%BDLP_CUSTOM_NODES%\comfyui_controlnet_aux\requirements.txt" (
	"%BDLP_COMFYUI_PY%" -m pip install -r "%BDLP_CUSTOM_NODES%\comfyui_controlnet_aux\requirements.txt"
	if errorlevel 1 exit /b %errorlevel%
)

echo Installing ComfyUI Advanced ControlNet nodes.
if not exist "%BDLP_CUSTOM_NODES%\ComfyUI-Advanced-ControlNet\.git" (
	git clone --depth 1 https://github.com/Kosinkadink/ComfyUI-Advanced-ControlNet.git "%BDLP_CUSTOM_NODES%\ComfyUI-Advanced-ControlNet"
	if errorlevel 1 exit /b %errorlevel%
) else (
	git -C "%BDLP_CUSTOM_NODES%\ComfyUI-Advanced-ControlNet" pull --ff-only
	if errorlevel 1 exit /b %errorlevel%
)

if exist "%BDLP_CUSTOM_NODES%\ComfyUI-Advanced-ControlNet\requirements.txt" (
	"%BDLP_COMFYUI_PY%" -m pip install -r "%BDLP_CUSTOM_NODES%\ComfyUI-Advanced-ControlNet\requirements.txt"
	if errorlevel 1 exit /b %errorlevel%
)

if not exist "%BDLP_MODELS%\controlnet\FLUX.1-dev-ControlNet-Union-Pro-2.0.safetensors" (
	echo Downloading Flux ControlNet Union Pro 2.0 model.
	set "BDLP_DOWNLOAD_LABEL=Flux ControlNet Union Pro 2.0"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Shakker-Labs/FLUX.1-dev-ControlNet-Union-Pro-2.0/resolve/main/diffusion_pytorch_model.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\controlnet\FLUX.1-dev-ControlNet-Union-Pro-2.0.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file-parallel.mjs
	if errorlevel 1 exit /b %errorlevel%
)

echo Flux ControlNet install complete.
echo Model: %BDLP_MODELS%\controlnet\FLUX.1-dev-ControlNet-Union-Pro-2.0.safetensors
echo Nodes: %BDLP_CUSTOM_NODES%\comfyui_controlnet_aux
echo Nodes: %BDLP_CUSTOM_NODES%\ComfyUI-Advanced-ControlNet
echo Restart ComfyUI so the new nodes are loaded.
