@echo off
setlocal
cd /d "%~dp0.."

set "BDLP_NODE=%CD%\tools\node.cmd"
set "BDLP_MODELS=%CD%\ai-video-worker\ComfyUI-master\models"
set "HTTP_PROXY="
set "HTTPS_PROXY="
set "ALL_PROXY="
set "GIT_HTTP_PROXY="
set "GIT_HTTPS_PROXY="

if not exist "%BDLP_NODE%" (
	echo Missing local Node runner.
	echo Expected: %BDLP_NODE%
	exit /b 1
)

if not exist "%BDLP_MODELS%\diffusion_models" mkdir "%BDLP_MODELS%\diffusion_models"
if not exist "%BDLP_MODELS%\clip" mkdir "%BDLP_MODELS%\clip"
if not exist "%BDLP_MODELS%\text_encoders" mkdir "%BDLP_MODELS%\text_encoders"
if not exist "%BDLP_MODELS%\vae" mkdir "%BDLP_MODELS%\vae"

if not exist "%BDLP_MODELS%\diffusion_models\flux1-krea-dev_fp8_scaled.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=Flux model"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Comfy-Org/FLUX.1-Krea-dev_ComfyUI/resolve/main/split_files/diffusion_models/flux1-krea-dev_fp8_scaled.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\diffusion_models\flux1-krea-dev_fp8_scaled.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file.mjs
	if errorlevel 1 exit /b %errorlevel%
)

if not exist "%BDLP_MODELS%\clip\clip_l.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=CLIP-L"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/comfyanonymous/flux_text_encoders/resolve/main/clip_l.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\clip\clip_l.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file.mjs
	if errorlevel 1 exit /b %errorlevel%
)

if not exist "%BDLP_MODELS%\text_encoders\t5xxl_fp8_e4m3fn.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=T5 text encoder"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/comfyanonymous/flux_text_encoders/resolve/main/t5xxl_fp8_e4m3fn.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\text_encoders\t5xxl_fp8_e4m3fn.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file.mjs
	if errorlevel 1 exit /b %errorlevel%
)

if not exist "%BDLP_MODELS%\vae\ae.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=Flux VAE"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Comfy-Org/Lumina_Image_2.0_Repackaged/resolve/main/split_files/vae/ae.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\vae\ae.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file.mjs
	if errorlevel 1 exit /b %errorlevel%
)

echo Flux image model files are in the ComfyUI models folder.
