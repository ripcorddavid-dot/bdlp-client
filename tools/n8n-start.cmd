@echo off
cd /d "%~dp0..\n8n-local"
where docker >nul 2>nul
if errorlevel 1 (
	echo Docker was not found on PATH. Install/start Docker Desktop, then rerun this command.
	exit /b 1
)
docker compose --env-file ..\.env up -d
