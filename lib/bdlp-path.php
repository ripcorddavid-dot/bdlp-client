<?php

require_once __DIR__ . DIRECTORY_SEPARATOR . 'bdlp-env.php';

function bdlp_script_base(): string
{
	$scriptDir = str_replace('\\', '/', dirname($_SERVER['SCRIPT_NAME'] ?? '/bdlp-client/index.php'));
	return rtrim($scriptDir, '/');
}

function bdlp_base_path(): string
{
	$configured = bdlp_env('BDLP_BASE_PATH');
	if ($configured !== '') {
		return '/' . trim($configured, '/') . '/';
	}

	$scriptBase = bdlp_script_base();
	return $scriptBase === '' ? '/' : $scriptBase . '/';
}

function bdlp_astro_origin(): string
{
	return rtrim(bdlp_env('BDLP_ASTRO_URL', 'http://127.0.0.1:4321'), '/');
}

function bdlp_public_base(): string
{
	$configured = bdlp_env('BDLP_PUBLIC_ASTRO_URL');
	if ($configured !== '') {
		return rtrim($configured, '/');
	}

	$hostHeader = $_SERVER['HTTP_HOST'] ?? 'localhost';
	$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
	$scriptBase = bdlp_script_base();

	return $scheme . '://' . $hostHeader . ($scriptBase === '' ? '' : $scriptBase);
}

function bdlp_runtime_port(): int
{
	$runtimePortPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . 'data' . DIRECTORY_SEPARATOR . 'runtime' . DIRECTORY_SEPARATOR . 'bdlp-server.port';
	$runtimePort = is_file($runtimePortPath) ? trim((string) file_get_contents($runtimePortPath)) : '';
	if (preg_match('/^\d{2,5}$/', $runtimePort)) {
		return (int) $runtimePort;
	}

	$parts = parse_url(bdlp_astro_origin());
	return (int) ($parts['port'] ?? 4321);
}

function bdlp_requested_astro_path(): string
{
	$requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
	$scriptBase = bdlp_script_base();

	if ($scriptBase !== '' && $scriptBase !== '/' && str_starts_with($requestPath, $scriptBase)) {
		$requestPath = substr($requestPath, strlen($scriptBase));
	}

	if ($requestPath === '' || $requestPath === '/' || $requestPath === '/index.php') {
		$requestPath = '/business-overview/';
	}

	if (!str_starts_with($requestPath, '/')) {
		$requestPath = '/' . $requestPath;
	}

	$basePath = rtrim(bdlp_base_path(), '/');
	if ($basePath !== '' && !str_starts_with($requestPath, $basePath . '/') && $requestPath !== $basePath) {
		return $basePath . $requestPath;
	}

	return $requestPath;
}

function bdlp_rewrite_location(string $location, string $astroOrigin, string $publicBase, string $basePath): string
{
	if ($location === '') {
		return $location;
	}

	$basePathTrimmed = rtrim($basePath, '/');

	if (str_starts_with($location, $astroOrigin)) {
		$path = substr($location, strlen($astroOrigin));
		if ($path === '' || $path === '/') {
			return $publicBase . '/';
		}

		if ($basePathTrimmed !== '' && str_starts_with($path, $basePathTrimmed . '/')) {
			return $publicBase . substr($path, strlen($basePathTrimmed));
		}

		if ($basePathTrimmed !== '' && $path === $basePathTrimmed) {
			return $publicBase . '/';
		}

		return $publicBase . $path;
	}

	if (str_starts_with($location, '/')) {
		if ($basePathTrimmed !== '' && str_starts_with($location, $basePathTrimmed . '/')) {
			return $publicBase . substr($location, strlen($basePathTrimmed));
		}

		if ($basePathTrimmed !== '' && $location === $basePathTrimmed) {
			return $publicBase . '/';
		}

		return $publicBase . $location;
	}

	return $location;
}
