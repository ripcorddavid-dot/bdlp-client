@echo off
setlocal
cd /d "%~dp0.."

set "BDLP_COMFYUI_MODELS=%CD%\ai-video-worker\ComfyUI-master\models"
set "BDLP_HF=%CD%\ai-video-worker\.venv\Scripts\hf.exe"
set "HTTP_PROXY="
set "HTTPS_PROXY="
set "ALL_PROXY="
set "GIT_HTTP_PROXY="
set "GIT_HTTPS_PROXY="
set "HF_HOME=%CD%\.codex-tmp\hf-home"
set "HF_XET_CACHE=%CD%\.codex-tmp\hf-xet-cache"
set "HF_XET_LOG_DIR=%CD%\.codex-tmp\hf-xet-logs"

if not exist "%HF_HOME%" mkdir "%HF_HOME%"
if not exist "%HF_XET_CACHE%" mkdir "%HF_XET_CACHE%"
if not exist "%HF_XET_LOG_DIR%" mkdir "%HF_XET_LOG_DIR%"

if not exist "%BDLP_HF%" (
	echo Missing Hugging Face CLI.
	echo Expected: %BDLP_HF%
	exit /b 1
)

if not exist "%BDLP_COMFYUI_MODELS%" (
	echo Missing ComfyUI models folder.
	echo Expected: %BDLP_COMFYUI_MODELS%
	exit /b 1
)

echo Downloading Flux.1 dev ComfyUI model files.
echo Target: %BDLP_COMFYUI_MODELS%
echo This is a very large download and may take a while.

if not exist "%BDLP_COMFYUI_MODELS%\diffusion_models" mkdir "%BDLP_COMFYUI_MODELS%\diffusion_models"
if not exist "%BDLP_COMFYUI_MODELS%\clip" mkdir "%BDLP_COMFYUI_MODELS%\clip"
if not exist "%BDLP_COMFYUI_MODELS%\text_encoders" mkdir "%BDLP_COMFYUI_MODELS%\text_encoders"
if not exist "%BDLP_COMFYUI_MODELS%\vae" mkdir "%BDLP_COMFYUI_MODELS%\vae"

if not exist "%BDLP_COMFYUI_MODELS%\diffusion_models\flux1-krea-dev_fp8_scaled.safetensors" (
	"%BDLP_HF%" download Comfy-Org/FLUX.1-Krea-dev_ComfyUI split_files/diffusion_models/flux1-krea-dev_fp8_scaled.safetensors --local-dir "%BDLP_COMFYUI_MODELS%"
	if errorlevel 1 exit /b %errorlevel%
	if exist "%BDLP_COMFYUI_MODELS%\split_files\diffusion_models\flux1-krea-dev_fp8_scaled.safetensors" move /Y "%BDLP_COMFYUI_MODELS%\split_files\diffusion_models\flux1-krea-dev_fp8_scaled.safetensors" "%BDLP_COMFYUI_MODELS%\diffusion_models\flux1-krea-dev_fp8_scaled.safetensors"
) else (
	echo Flux model already exists.
)

if not exist "%BDLP_COMFYUI_MODELS%\clip\clip_l.safetensors" (
	"%BDLP_HF%" download comfyanonymous/flux_text_encoders clip_l.safetensors --local-dir "%BDLP_COMFYUI_MODELS%\clip"
	if errorlevel 1 exit /b %errorlevel%
) else (
	echo CLIP-L already exists.
)

if not exist "%BDLP_COMFYUI_MODELS%\text_encoders\t5xxl_fp8_e4m3fn.safetensors" (
	"%BDLP_HF%" download comfyanonymous/flux_text_encoders t5xxl_fp8_e4m3fn.safetensors --local-dir "%BDLP_COMFYUI_MODELS%\text_encoders"
	if errorlevel 1 exit /b %errorlevel%
) else (
	echo T5 text encoder already exists.
)

if not exist "%BDLP_COMFYUI_MODELS%\vae\ae.safetensors" (
	"%BDLP_HF%" download Comfy-Org/Lumina_Image_2.0_Repackaged split_files/vae/ae.safetensors --local-dir "%BDLP_COMFYUI_MODELS%"
	if errorlevel 1 exit /b %errorlevel%
	if exist "%BDLP_COMFYUI_MODELS%\split_files\vae\ae.safetensors" move /Y "%BDLP_COMFYUI_MODELS%\split_files\vae\ae.safetensors" "%BDLP_COMFYUI_MODELS%\vae\ae.safetensors"
) else (
	echo Flux VAE already exists.
)

echo Flux image model files are in the ComfyUI models folder.
