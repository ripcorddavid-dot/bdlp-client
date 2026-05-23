@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $res = Invoke-WebRequest -Uri 'http://127.0.0.1:8188/system_stats' -UseBasicParsing -TimeoutSec 10; Write-Host ('ComfyUI OK: HTTP ' + $res.StatusCode) } catch { Write-Host ('ComfyUI is not reachable: ' + $_.Exception.Message); exit 1 }"
