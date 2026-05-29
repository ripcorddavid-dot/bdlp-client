@echo off
setlocal
cd /d "%~dp0"

echo Starting BDLP Client for XAMPP...
call tools\bdlp-xampp-start.cmd
if errorlevel 1 (
	echo BDLP Client could not start. Check data\logs\bdlp-server.err.log
	pause
	exit /b 1
)

echo.
echo BDLP Client is starting.
echo Open this link in your browser:
echo   http://localhost/bdlp-client/
echo.
echo Direct Astro link (same app):
echo   http://127.0.0.1:4321/bdlp-client/
echo.
pause
