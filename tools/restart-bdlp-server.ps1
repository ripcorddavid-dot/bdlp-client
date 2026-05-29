$ErrorActionPreference = "SilentlyContinue"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$connections = Get-NetTCPConnection -LocalPort 4321 -State Listen
foreach ($connection in $connections) {
	Stop-Process -Id $connection.OwningProcess -Force
	Write-Host "Stopped process $($connection.OwningProcess) on port 4321."
}
Start-Sleep -Seconds 1
& (Join-Path $Root "tools\bdlp-xampp-start.cmd")
