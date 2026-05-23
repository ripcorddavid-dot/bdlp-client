@echo off
setlocal
cd /d "%~dp0.."

set "BDLP_COMFYUI_MODELS=%CD%\ai-video-worker\ComfyUI-master\models"
set "BDLP_HF=%CD%\ai-video-worker\.venv\Scripts\hf.exe"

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

echo Downloading Wan2.2 14B T2V ComfyUI model files.
echo Target: %BDLP_COMFYUI_MODELS%
echo This is much heavier than the 5B set and is intended for the stronger work PC.

"%BDLP_HF%" download Comfy-Org/Wan_2.2_ComfyUI_Repackaged ^
	split_files/diffusion_models/wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors ^
	split_files/diffusion_models/wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors ^
	split_files/text_encoders/umt5_xxl_fp8_e4m3fn_scaled.safetensors ^
	split_files/vae/wan_2.1_vae.safetensors ^
	--local-dir "%BDLP_COMFYUI_MODELS%"

if errorlevel 1 exit /b %errorlevel%

if not exist "%BDLP_COMFYUI_MODELS%\diffusion_models" mkdir "%BDLP_COMFYUI_MODELS%\diffusion_models"
if not exist "%BDLP_COMFYUI_MODELS%\text_encoders" mkdir "%BDLP_COMFYUI_MODELS%\text_encoders"
if not exist "%BDLP_COMFYUI_MODELS%\vae" mkdir "%BDLP_COMFYUI_MODELS%\vae"

if exist "%BDLP_COMFYUI_MODELS%\split_files\diffusion_models\wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors" move /Y "%BDLP_COMFYUI_MODELS%\split_files\diffusion_models\wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors" "%BDLP_COMFYUI_MODELS%\diffusion_models\wan2.2_t2v_high_noise_14B_fp8_scaled.safetensors"
if exist "%BDLP_COMFYUI_MODELS%\split_files\diffusion_models\wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors" move /Y "%BDLP_COMFYUI_MODELS%\split_files\diffusion_models\wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors" "%BDLP_COMFYUI_MODELS%\diffusion_models\wan2.2_t2v_low_noise_14B_fp8_scaled.safetensors"
if exist "%BDLP_COMFYUI_MODELS%\split_files\text_encoders\umt5_xxl_fp8_e4m3fn_scaled.safetensors" move /Y "%BDLP_COMFYUI_MODELS%\split_files\text_encoders\umt5_xxl_fp8_e4m3fn_scaled.safetensors" "%BDLP_COMFYUI_MODELS%\text_encoders\umt5_xxl_fp8_e4m3fn_scaled.safetensors"
if exist "%BDLP_COMFYUI_MODELS%\split_files\vae\wan_2.1_vae.safetensors" move /Y "%BDLP_COMFYUI_MODELS%\split_files\vae\wan_2.1_vae.safetensors" "%BDLP_COMFYUI_MODELS%\vae\wan_2.1_vae.safetensors"

echo Wan2.2 14B T2V files are in the ComfyUI models folder.
