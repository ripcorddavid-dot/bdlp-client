@echo off
cd /d "%~dp0..\n8n-local"
docker compose logs -f n8n
