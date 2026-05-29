<?php

require_once __DIR__ . DIRECTORY_SEPARATOR . 'bdlp-path.php';

function bdlp_proxy_request(string $targetUrl, string $astroOrigin, string $publicBase, string $basePath): void
{
	if (!function_exists('curl_init')) {
		http_response_code(500);
		header('Content-Type: text/plain; charset=utf-8');
		echo 'PHP cURL is required for the BDLP XAMPP front door.';
		exit;
	}

	$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
	$headers = [];
	foreach ($_SERVER as $key => $value) {
		if (!is_string($key) || !str_starts_with($key, 'HTTP_') || !is_string($value)) {
			continue;
		}

		$name = str_replace(' ', '-', ucwords(strtolower(str_replace('_', ' ', substr($key, 5)))));
		$lower = strtolower($name);
		if (in_array($lower, ['host', 'connection', 'content-length', 'transfer-encoding'], true)) {
			continue;
		}

		$headers[] = $name . ': ' . $value;
	}

	$targetParts = parse_url($targetUrl);
	$headers[] = 'Host: ' . ($targetParts['host'] ?? '127.0.0.1') . (isset($targetParts['port']) ? ':' . $targetParts['port'] : '');

	$body = in_array($method, ['POST', 'PUT', 'PATCH', 'DELETE'], true) ? file_get_contents('php://input') : null;

	$ch = curl_init($targetUrl);
	curl_setopt($ch, CURLOPT_CUSTOMREQUEST, $method);
	curl_setopt($ch, CURLOPT_HTTPHEADER, $headers);
	curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
	curl_setopt($ch, CURLOPT_HEADER, true);
	curl_setopt($ch, CURLOPT_FOLLOWLOCATION, false);
	curl_setopt($ch, CURLOPT_TIMEOUT, 300);
	curl_setopt($ch, CURLOPT_ENCODING, '');

	if ($body !== false && $body !== null && $body !== '') {
		curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
	}

	$raw = curl_exec($ch);
	if ($raw === false) {
		http_response_code(502);
		header('Content-Type: text/plain; charset=utf-8');
		echo 'Could not reach the BDLP Astro server at ' . $astroOrigin . '.';
		exit;
	}

	$status = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
	$headerSize = (int) curl_getinfo($ch, CURLINFO_HEADER_SIZE);
	curl_close($ch);

	$rawHeaders = substr($raw, 0, $headerSize);
	$rawBody = substr($raw, $headerSize);
	$skipHeaders = [
		'transfer-encoding' => true,
		'connection' => true,
		'content-encoding' => true,
		'keep-alive' => true,
	];

	http_response_code($status > 0 ? $status : 502);

	foreach (preg_split("/\r\n|\n|\r/", $rawHeaders) ?: [] as $line) {
		if ($line === '' || str_contains($line, ':') === false) {
			continue;
		}

		[$name, $value] = explode(':', $line, 2);
		$name = trim($name);
		$value = trim($value);
		$lower = strtolower($name);

		if (isset($skipHeaders[$lower])) {
			continue;
		}

		if ($lower === 'location') {
			$value = bdlp_rewrite_location($value, $astroOrigin, $publicBase, $basePath);
		}

		header($name . ': ' . $value, false);
	}

	echo $rawBody;
	exit;
}
