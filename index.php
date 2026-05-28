<?php
$root = __DIR__;
$astroBase = getenv('BDLP_ASTRO_URL') ?: 'http://127.0.0.1:4321';
$queryString = $_SERVER['QUERY_STRING'] ?? '';

function bdlp_public_astro_base(): string
{
	$configured = getenv('BDLP_PUBLIC_ASTRO_URL');
	if (is_string($configured) && trim($configured) !== '') {
		return rtrim(trim($configured), '/');
	}

	$hostHeader = $_SERVER['HTTP_HOST'] ?? 'localhost';
	$hostHeader = preg_replace('/:\d+$/', '', $hostHeader) ?: 'localhost';
	$host = in_array(strtolower($hostHeader), ['127.0.0.1', '::1'], true) ? 'localhost' : $hostHeader;
	$runtimePortPath = __DIR__ . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'runtime' . DIRECTORY_SEPARATOR . 'bdlp-server.port';
	$runtimePort = is_file($runtimePortPath) ? trim((string) file_get_contents($runtimePortPath)) : '';
	$port = preg_match('/^\d{2,5}$/', $runtimePort) ? (int) $runtimePort : 4321;
	return 'http://' . $host . ':' . $port;
}

$publicAstroBase = bdlp_public_astro_base();
$entryUrl = rtrim($publicAstroBase, '/') . '/business-overview/';

function bdlp_requested_astro_path(): string
{
	$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
	$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/bdlp-client/index.php'));
	$scriptDir = rtrim($scriptDir, '/');

	if ($scriptDir !== '' && $scriptDir !== '/' && str_starts_with($requestPath, $scriptDir)) {
		$requestPath = substr($requestPath, strlen($scriptDir));
	}

	if ($requestPath === '' || $requestPath === '/' || $requestPath === '/index.php') {
		return '/business-overview/';
	}

	return str_starts_with($requestPath, '/') ? $requestPath : '/' . $requestPath;
}

$astroPath = bdlp_requested_astro_path();
$target = rtrim($astroBase, '/') . $astroPath;
$publicTarget = rtrim($publicAstroBase, '/') . $astroPath;
if ($queryString !== '') {
	$target .= '?' . $queryString;
	$publicTarget .= '?' . $queryString;
}
$parts = parse_url($target);
$host = $parts['host'] ?? 'localhost';
$probeHost = strtolower($host) === 'localhost' ? '127.0.0.1' : $host;
$port = (int) ($parts['port'] ?? (($parts['scheme'] ?? 'http') === 'https' ? 443 : 80));
$startLock = $root . DIRECTORY_SEPARATOR . '.bdlp-astro-start.lock';

function bdlp_socket_is_open(string $host, int $port, float $timeout = 0.35): bool
{
	$socket = @fsockopen($host, $port, $errno, $errstr, $timeout);
	if (!$socket) {
		return false;
	}

	fclose($socket);
	return true;
}

function bdlp_can_autostart_astro(string $host, int $port): bool
{
	return $port === 4321 && in_array(strtolower($host), ['localhost', '127.0.0.1', '::1'], true);
}

function bdlp_start_astro(string $root, string $lockPath): void
{
	if (is_file($lockPath) && (time() - filemtime($lockPath)) < 20) {
		return;
	}

	@touch($lockPath);

	if (PHP_OS_FAMILY !== 'Windows') {
		return;
	}

	$script = $root . DIRECTORY_SEPARATOR . 'tools' . DIRECTORY_SEPARATOR . 'bdlp-localhost-start.cmd';
	if (!is_file($script)) {
		return;
	}

	$command = 'start "BDLP Astro" /B /D ' . escapeshellarg($root) . ' ' . escapeshellarg($script);
	$process = @popen($command, 'r');
	if (is_resource($process)) {
		@pclose($process);
	}
}

$isAstroReachable = bdlp_socket_is_open($probeHost, $port);
if (!$isAstroReachable && bdlp_can_autostart_astro($host, $port)) {
	bdlp_start_astro($root, $startLock);

	for ($attempt = 0; $attempt < 24; $attempt++) {
		usleep(250000);
		if (bdlp_socket_is_open($probeHost, $port, 0.2)) {
			$isAstroReachable = true;
			@unlink($startLock);
			break;
		}
	}
}

if ($isAstroReachable && !headers_sent()) {
	header('Location: ' . $publicTarget, true, 302);
	exit;
}
?>
<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8">
		<meta name="viewport" content="width=device-width, initial-scale=1">
		<title>BDLP Client</title>
		<style>
			:root {
				color-scheme: light;
				--brand: #179a55;
				--ink: #14251a;
				--muted: #5f7067;
				--panel: #ffffff;
				--soft: #eff6f1;
				--edge: #d8e6dc;
			}

			body {
				margin: 0;
				min-height: 100vh;
				display: grid;
				place-items: center;
				background: #f6faf7;
				color: var(--ink);
				font-family: Arial, Helvetica, sans-serif;
			}

			main {
				width: min(720px, calc(100% - 32px));
				padding: 32px;
				border: 1px solid var(--edge);
				background: var(--panel);
				box-shadow: 0 18px 42px rgba(20, 37, 26, 0.1);
			}

			p {
				margin: 0 0 16px;
				color: var(--muted);
				line-height: 1.65;
			}

			h1 {
				margin: 0 0 12px;
				font-size: 34px;
				line-height: 1.05;
			}

			a {
				display: inline-flex;
				align-items: center;
				justify-content: center;
				min-height: 42px;
				padding: 0 16px;
				background: var(--brand);
				color: #ffffff;
				font-weight: 700;
				text-decoration: none;
			}

			code {
				display: block;
				margin-top: 18px;
				padding: 12px;
				background: var(--soft);
				border: 1px solid var(--edge);
				color: var(--ink);
				overflow-wrap: anywhere;
			}
		</style>
		<meta http-equiv="refresh" content="3;url=<?php echo htmlspecialchars($entryUrl, ENT_QUOTES, 'UTF-8'); ?>">
	</head>
	<body>
		<main>
			<p>BDLP Astro Front Door</p>
			<h1>Starting BDLP Client</h1>
			<p>Use this localhost address as the front door. It will start the Astro app when needed and forward you to Business Context.</p>
			<p><a href="<?php echo htmlspecialchars($entryUrl, ENT_QUOTES, 'UTF-8'); ?>">Open localhost front door</a></p>
			<code><?php echo htmlspecialchars($entryUrl, ENT_QUOTES, 'UTF-8'); ?></code>
		</main>
	</body>
</html>
