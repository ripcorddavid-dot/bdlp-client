<?php

function bdlp_env(string $name, string $fallback = ''): string
{
	$value = getenv($name);
	if (is_string($value) && trim($value) !== '') {
		return trim($value);
	}

	$envPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . '.env';
	if (!is_file($envPath)) {
		return $fallback;
	}

	foreach (file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
		$line = trim($line);
		if ($line === '' || str_starts_with($line, '#') || !str_contains($line, '=')) {
			continue;
		}

		[$key, $value] = array_map('trim', explode('=', $line, 2));
		if ($key !== $name) {
			continue;
		}

		if (
			(str_starts_with($value, '"') && str_ends_with($value, '"')) ||
			(str_starts_with($value, "'") && str_ends_with($value, "'"))
		) {
			$value = substr($value, 1, -1);
		}

		return trim($value);
	}

	return $fallback;
}
