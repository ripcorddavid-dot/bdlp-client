param(
	[int]$PreferredPort = 4321,
	[switch]$NoBrowser
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$Node = Join-Path $Root "tools\node.cmd"
$Entry = Join-Path $Root "dist\server\entry.mjs"
$DataDir = Join-Path $Root "data"
$RuntimeDir = Join-Path $DataDir "runtime"
$LogDir = Join-Path $DataDir "logs"
$UploadDir = Join-Path $Root "public\uploads"
$EnvPath = Join-Path $Root ".env"
$PidPath = Join-Path $RuntimeDir "bdlp-server.pid"
$PortPath = Join-Path $RuntimeDir "bdlp-server.port"

function New-Secret([int]$Bytes = 32) {
	$buffer = New-Object byte[] $Bytes
	[System.Security.Cryptography.RandomNumberGenerator]::Fill($buffer)
	return [Convert]::ToBase64String($buffer).Replace("+", "-").Replace("/", "_").TrimEnd("=")
}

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

function Find-Port([int]$StartPort) {
	for ($port = $StartPort; $port -le ($StartPort + 30); $port++) {
		if (-not (Test-Port $port)) { return $port }
	}
	throw "No free local port found from $StartPort to $($StartPort + 30)."
}

function Existing-ServerUrl() {
	if ((Test-Path $PidPath) -and (Test-Path $PortPath)) {
		$pidValue = [int](Get-Content -Path $PidPath -Raw)
		$portValue = [int](Get-Content -Path $PortPath -Raw)
		$process = Get-Process -Id $pidValue -ErrorAction SilentlyContinue
		if ($process -and (Test-Port $portValue)) {
			return "http://127.0.0.1:$portValue/"
		}
	}
	return ""
}

New-Item -ItemType Directory -Force -Path $DataDir, $RuntimeDir, $LogDir, $UploadDir | Out-Null

if (-not (Test-Path $Node)) {
	throw "Bundled Node runtime is missing: $Node"
}

if (-not (Test-Path $Entry)) {
	throw "Built server is missing: $Entry. For a customer package, run tools\create-portable-release.ps1 before shipping."
}

$existing = Existing-ServerUrl
if ($existing) {
	Write-Host "BDLP Client is already running:"
	Write-Host $existing
	if (-not $NoBrowser) { Start-Process $existing | Out-Null }
	exit 0
}

if (-not (Test-Path $EnvPath)) {
	$secret = New-Secret 48
	$token = New-Secret 32
	$envText = @"
BDLP_ASTRO_DB_PATH=./data/bdlp.sqlite
BDLP_REQUIRE_AUTH=true
BDLP_ALLOWED_ORIGINS=
BDLP_UPLOAD_DIR=./public/uploads
BDLP_BACKUP_DIR=./data/backups
BDLP_ASTRO_URL=http://127.0.0.1:$PreferredPort
BDLP_PUBLIC_ASTRO_URL=http://127.0.0.1:$PreferredPort
BDLP_TIMEZONE=Africa/Johannesburg
BDLP_N8N_TOKEN=$token
BDLP_SECRET_KEY=$secret
BDLP_GENERATE_SOCIAL_IMAGES=false
HOST=127.0.0.1
PORT=$PreferredPort
"@
	[System.IO.File]::WriteAllText($EnvPath, $envText, [System.Text.UTF8Encoding]::new($false))
}

$port = Find-Port $PreferredPort
$url = "http://127.0.0.1:$port/"
$stdout = Join-Path $LogDir "bdlp-server.out.log"
$stderr = Join-Path $LogDir "bdlp-server.err.log"

$env:HOST = "127.0.0.1"
$env:PORT = [string]$port
$env:BDLP_ASTRO_URL = $url.TrimEnd("/")
$env:BDLP_PUBLIC_ASTRO_URL = $url.TrimEnd("/")

$process = Start-Process -FilePath $Node -ArgumentList @("dist\server\entry.mjs") -WorkingDirectory $Root -RedirectStandardOutput $stdout -RedirectStandardError $stderr -PassThru -WindowStyle Hidden
Set-Content -Path $PidPath -Value $process.Id -Encoding ASCII
Set-Content -Path $PortPath -Value $port -Encoding ASCII

$ready = $false
for ($i = 0; $i -lt 30; $i++) {
	Start-Sleep -Milliseconds 500
	if (Test-Port $port) {
		$ready = $true
		break
	}
	if ((Get-Process -Id $process.Id -ErrorAction SilentlyContinue) -eq $null) {
		break
	}
}

if (-not $ready) {
	Write-Host "BDLP Client did not open its web port."
	Write-Host "Log: $stdout"
	Write-Host "Error log: $stderr"
	if (Test-Path $stderr) { Get-Content -Path $stderr -Tail 30 }
	exit 1
}

Write-Host "BDLP Client is running:"
Write-Host $url
Write-Host "First run opens the admin setup/login screen."
if (-not $NoBrowser) { Start-Process $url | Out-Null }
