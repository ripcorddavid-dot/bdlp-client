<?php

require_once __DIR__ . DIRECTORY_SEPARATOR . 'bdlp-path.php';

function bdlp_socket_is_open(string $host, int $port, float $timeout = 0.35): bool
{
	$socket = @fsockopen($host, $port, $errno, $errstr, $timeout);
	if (!$socket) {
		return false;
	}

	fclose($socket);
	return true;
}

function bdlp_can_autostart_astro(): bool
{
	$parts = parse_url(bdlp_astro_origin());
	$host = strtolower($parts['host'] ?? '127.0.0.1');
	$port = (int) ($parts['port'] ?? 4321);

	return $port === 4321 && in_array($host, ['localhost', '127.0.0.1', '::1'], true);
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

	$script = $root . DIRECTORY_SEPARATOR . 'tools' . DIRECTORY_SEPARATOR . 'bdlp-xampp-start.cmd';
	if (!is_file($script)) {
		return;
	}

	$command = 'start "BDLP Astro" /B /D ' . escapeshellarg($root) . ' ' . escapeshellarg($script);
	$process = @popen($command, 'r');
	if (is_resource($process)) {
		@pclose($process);
	}
}

function bdlp_wait_for_astro(string $probeHost, int $probePort, string $startLock, int $attempts = 40): bool
{
	for ($attempt = 0; $attempt < $attempts; $attempt++) {
		usleep(500000);
		if (bdlp_socket_is_open($probeHost, $probePort, 0.2)) {
			@unlink($startLock);
			return true;
		}
	}

	return bdlp_socket_is_open($probeHost, $probePort, 0.2);
}

function bdlp_ensure_astro_running(string $root, string $startLock): bool
{
	$parts = parse_url(bdlp_astro_origin());
	$probeHost = strtolower($parts['host'] ?? '127.0.0.1') === 'localhost' ? '127.0.0.1' : ($parts['host'] ?? '127.0.0.1');
	$probePort = bdlp_runtime_port();

	if (bdlp_socket_is_open($probeHost, $probePort)) {
		return true;
	}

	if (!bdlp_can_autostart_astro()) {
		return false;
	}

	bdlp_start_astro($root, $startLock);
	return bdlp_wait_for_astro($probeHost, $probePort, $startLock);
}
