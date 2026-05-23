@echo off
setlocal
cd /d "%~dp0.."

set "BDLP_NODE=%CD%\tools\node.cmd"
set "BDLP_MODELS=%CD%\ai-video-worker\ComfyUI-master\models"
set "BDLP_DOWNLOAD_CONCURRENCY=8"
set "HTTP_PROXY="
set "HTTPS_PROXY="
set "ALL_PROXY="

if not exist "%BDLP_MODELS%\diffusion_models" mkdir "%BDLP_MODELS%\diffusion_models"
if not exist "%BDLP_MODELS%\text_encoders" mkdir "%BDLP_MODELS%\text_encoders"
if not exist "%BDLP_MODELS%\vae" mkdir "%BDLP_MODELS%\vae"

if not exist "%BDLP_MODELS%\diffusion_models\qwen_image_2512_fp8_e4m3fn.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=Qwen-Image 2512 model"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/diffusion_models/qwen_image_2512_fp8_e4m3fn.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\diffusion_models\qwen_image_2512_fp8_e4m3fn.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file-parallel.mjs
	if errorlevel 1 exit /b %errorlevel%
)

if not exist "%BDLP_MODELS%\text_encoders\qwen_2.5_vl_7b_fp8_scaled.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=Qwen 2.5 VL text encoder"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/text_encoders/qwen_2.5_vl_7b_fp8_scaled.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\text_encoders\qwen_2.5_vl_7b_fp8_scaled.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file-parallel.mjs
	if errorlevel 1 exit /b %errorlevel%
)

if not exist "%BDLP_MODELS%\vae\qwen_image_vae.safetensors" (
	set "BDLP_DOWNLOAD_LABEL=Qwen Image VAE"
	set "BDLP_DOWNLOAD_URL=https://huggingface.co/Comfy-Org/Qwen-Image_ComfyUI/resolve/main/split_files/vae/qwen_image_vae.safetensors"
	set "BDLP_DOWNLOAD_OUT=%BDLP_MODELS%\vae\qwen_image_vae.safetensors"
	call "%BDLP_NODE%" tools\download-hf-file-parallel.mjs
	if errorlevel 1 exit /b %errorlevel%
)

echo Qwen image model files are in the ComfyUI models folder.
