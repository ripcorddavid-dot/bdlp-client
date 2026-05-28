param(
	[string]$OutputDir = "releases\BDLP-Client-Portable",
	[switch]$SkipBuild
)

$ErrorActionPreference = "Stop"
$Root = Resolve-Path (Join-Path $PSScriptRoot "..")
$OutputPath = Join-Path $Root $OutputDir
$BundledNodeDir = Join-Path $Root "tools\node-v24.15.0-win-x64"

function Copy-Tree([string]$Source, [string]$Destination, [string[]]$ExcludeDirs = @(), [string[]]$ExcludeFiles = @()) {
	if (-not (Test-Path $Source)) { return }
	New-Item -ItemType Directory -Force -Path $Destination | Out-Null
	$xd = @()
	foreach ($dir in $ExcludeDirs) { $xd += @("/XD", (Join-Path $Source $dir)) }
	$xf = @()
	foreach ($file in $ExcludeFiles) { $xf += @("/XF", $file) }
	$arguments = @($Source, $Destination, "/MIR", "/NFL", "/NDL", "/NJH", "/NJS", "/NP") + $xd + $xf
	& robocopy @arguments | Out-Null
	if ($LASTEXITCODE -gt 7) { throw "robocopy failed for $Source with exit code $LASTEXITCODE" }
}

if (-not $SkipBuild) {
	& (Join-Path $Root "tools\npm.cmd") run build
	if ($LASTEXITCODE -ne 0) { throw "Build failed. Portable release was not created." }
}

if (-not (Test-Path $BundledNodeDir)) {
	throw "Bundled Node runtime is missing: tools\node-v24.15.0-win-x64"
}

if (Test-Path $OutputPath) {
	$resolvedOutput = Resolve-Path $OutputPath
	if (-not $resolvedOutput.Path.StartsWith($Root.Path, [System.StringComparison]::OrdinalIgnoreCase)) {
		throw "Refusing to remove output outside project root: $($resolvedOutput.Path)"
	}
	Get-ChildItem -LiteralPath $resolvedOutput.Path -Recurse -Force | ForEach-Object { $_.Attributes = "Normal" }
	Remove-Item -LiteralPath $resolvedOutput.Path -Recurse -Force
}

New-Item -ItemType Directory -Force -Path $OutputPath | Out-Null

foreach ($file in @(
	"BDLP-Start.cmd",
	"BDLP-Stop.cmd",
	"BDLP-Status.cmd",
	"package.json",
	"package-lock.json",
	".env.example",
	"README.md",
	"astro.config.mjs"
)) {
	Copy-Item -LiteralPath (Join-Path $Root $file) -Destination (Join-Path $OutputPath $file) -Force
}

Copy-Tree (Join-Path $Root "dist") (Join-Path $OutputPath "dist")
Copy-Tree (Join-Path $Root "public") (Join-Path $OutputPath "public") -ExcludeDirs @("uploads")
Copy-Tree (Join-Path $Root "node_modules") (Join-Path $OutputPath "node_modules")
Copy-Tree (Join-Path $Root "n8n-local") (Join-Path $OutputPath "n8n-local") -ExcludeDirs @("data")
Copy-Tree (Join-Path $Root "tools") (Join-Path $OutputPath "tools") -ExcludeDirs @("n8n-master", "__pycache__") -ExcludeFiles @("*.log", "*.err", "*.out")

New-Item -ItemType Directory -Force -Path (Join-Path $OutputPath "data") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $OutputPath "data\backups") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $OutputPath "data\logs") | Out-Null
New-Item -ItemType Directory -Force -Path (Join-Path $OutputPath "public\uploads") | Out-Null

$customerReadme = @"
# BDLP Client Portable

This is the customer-ready local edition of BDLP Client.

## Start

Double-click:

`BDLP-Start.cmd`

The app opens at:

`http://127.0.0.1:4321/`

If port 4321 is busy, the launcher chooses the next free local port and prints the correct link.

## First Run

The first run creates:

- `.env` with a unique local encryption secret and n8n token
- `data/bdlp.sqlite`
- `data/backups`
- `data/logs`
- `public/uploads`

The first browser screen creates the first administrator account.

## Stop / Status

- `BDLP-Stop.cmd`
- `BDLP-Status.cmd`

## Important

- No XAMPP is required.
- No global Node install is required.
- No npm install is required in the customer package.
- Customer data stays inside `data/` and `public/uploads/`.
- Back up `data/`, `.env`, and `public/uploads/`.
- Optional integrations such as WordPress, SMTP/IMAP, n8n, and AI image/video providers are configured inside the app or `.env`.
"@

[System.IO.File]::WriteAllText((Join-Path $OutputPath "CUSTOMER-README.md"), $customerReadme, [System.Text.UTF8Encoding]::new($false))

Write-Host "Portable release created:"
Write-Host $OutputPath
Write-Host "Customer launcher:"
Write-Host (Join-Path $OutputPath "BDLP-Start.cmd")
