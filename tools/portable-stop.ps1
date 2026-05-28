$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$PidPath = Join-Path $Root "data\runtime\bdlp-server.pid"
$PortPath = Join-Path $Root "data\runtime\bdlp-server.port"

if (-not (Test-Path $PidPath)) {
	Write-Host "BDLP Client is not marked as running."
	exit 0
}

$pidValue = [int](Get-Content -Path $PidPath -Raw)
$process = Get-Process -Id $pidValue -ErrorAction SilentlyContinue
if ($process) {
	$output = & taskkill.exe /PID $pidValue /T /F 2>&1
	if ($LASTEXITCODE -ne 0) {
		Write-Host $output
		throw "Could not stop BDLP Client process $pidValue."
	}
	Start-Sleep -Milliseconds 500
	if (Get-Process -Id $pidValue -ErrorAction SilentlyContinue) {
		throw "BDLP Client process $pidValue is still running."
	}
	Write-Host "Stopped BDLP Client process $pidValue."
} else {
	Write-Host "BDLP Client process $pidValue was not running."
}

Remove-Item -LiteralPath $PidPath -Force -ErrorAction SilentlyContinue
Remove-Item -LiteralPath $PortPath -Force -ErrorAction SilentlyContinue
