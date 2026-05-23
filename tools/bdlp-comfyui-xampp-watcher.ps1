$ErrorActionPreference = "SilentlyContinue"

$projectRoot = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$logDir = Join-Path $projectRoot "data"
$logPath = Join-Path $logDir "comfyui-xampp-watcher.log"
$startScript = Join-Path $projectRoot "tools\ai-video-start-comfyui-lowvram.cmd"
$mutex = New-Object System.Threading.Mutex($false, "Global\BDLP_ComfyUI_XAMPP_Watcher")

function Write-BdlpLog($message) {
	if (!(Test-Path -LiteralPath $logDir)) {
		New-Item -ItemType Directory -Force -Path $logDir | Out-Null
	}
	$stamp = Get-Date -Format "yyyy-MM-dd HH:mm:ss"
	Add-Content -LiteralPath $logPath -Value "[$stamp] $message"
}

function Test-ComfyUiReady {
	try {
		$res = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:8188/system_stats" -TimeoutSec 5
		return [int]$res.StatusCode -ge 200 -and [int]$res.StatusCode -lt 500
	} catch {
		return $false
	}
}

function Test-XamppRunning {
	$processes = Get-Process -ErrorAction SilentlyContinue | Where-Object {
		$_.ProcessName -in @("xampp-control", "httpd", "mysqld")
	}
	return [bool]$processes
}

if (!$mutex.WaitOne(0)) {
	exit 0
}

Write-BdlpLog "Watcher started."

try {
	while ($true) {
		if ((Test-XamppRunning) -and !(Test-ComfyUiReady)) {
			if (Test-Path -LiteralPath $startScript) {
				Write-BdlpLog "XAMPP is running and ComfyUI is not reachable. Starting ComfyUI."
				Start-Process -FilePath $startScript -WorkingDirectory $projectRoot -WindowStyle Hidden
				Start-Sleep -Seconds 45
			} else {
				Write-BdlpLog "ComfyUI start script missing: $startScript"
				Start-Sleep -Seconds 60
			}
		} else {
			Start-Sleep -Seconds 20
		}
	}
} finally {
	Write-BdlpLog "Watcher stopped."
	$mutex.ReleaseMutex() | Out-Null
	$mutex.Dispose()
}
