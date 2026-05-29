@echo off
setlocal
cd /d "%~dp0.."

if not exist "data\logs" mkdir "data\logs"
if not exist "data\runtime" mkdir "data\runtime"

if not exist "dist\server\entry.mjs" (
	echo Building BDLP Client for XAMPP...
	call tools\npm.cmd run build >> "data\logs\bdlp-xampp-build.log" 2>> "data\logs\bdlp-xampp-build.err"
	if errorlevel 1 exit /b 1
)

set "HOST=127.0.0.1"
set "PORT=4321"
set "BDLP_BASE_PATH=/bdlp-client"
set "BDLP_ASTRO_URL=http://127.0.0.1:4321"
set "BDLP_PUBLIC_ASTRO_URL=http://localhost/bdlp-client"

for /f "usebackq tokens=1,* delims==" %%A in (`findstr /r /b /v "#" ".env" 2^>nul`) do (
	set "%%A=%%B"
)

set "HOST=127.0.0.1"
set "PORT=4321"
set "BDLP_BASE_PATH=/bdlp-client"
set "BDLP_ASTRO_URL=http://127.0.0.1:4321"
set "BDLP_PUBLIC_ASTRO_URL=http://localhost/bdlp-client"

echo 4321> "data\runtime\bdlp-server.port"
start "BDLP Astro" /B cmd /c "tools\astro-start.cmd >> data\logs\bdlp-server.out.log 2>> data\logs\bdlp-server.err.log"

exit /b 0
