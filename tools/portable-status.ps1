$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$PidPath = Join-Path $Root "data\runtime\bdlp-server.pid"
$PortPath = Join-Path $Root "data\runtime\bdlp-server.port"

function Test-Port([int]$Port) {
	try {
		$client = [System.Net.Sockets.TcpClient]::new()
		$task = $client.ConnectAsync("127.0.0.1", $Port)
		if (-not $task.Wait(500)) {
			$client.Dispose()
			return $false
		}
		$connected = $client.Connected
		$client.Dispose()
		return $connected
	} catch {
		return $false
	}
}

if (-not (Test-Path $PidPath) -or -not (Test-Path $PortPath)) {
	Write-Host "BDLP Client is not running."
	exit 0
}

$pidValue = [int](Get-Content -Path $PidPath -Raw)
$portValue = [int](Get-Content -Path $PortPath -Raw)
$process = Get-Process -Id $pidValue -ErrorAction SilentlyContinue
$listening = Test-Port $portValue

if ($process -and $listening) {
	Write-Host "BDLP Client is running:"
	Write-Host "http://127.0.0.1:$portValue/"
	Write-Host "Process ID: $pidValue"
} else {
	Write-Host "BDLP Client is not currently reachable. Run BDLP-Start.cmd."
}
