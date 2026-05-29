<?php
$root = __DIR__;
$queryString = $_SERVER['QUERY_STRING'] ?? '';
$startLock = $root . DIRECTORY_SEPARATOR . '.bdlp-astro-start.lock';

require_once $root . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'bdlp-autostart.php';
require_once $root . DIRECTORY_SEPARATOR . 'lib' . DIRECTORY_SEPARATOR . 'bdlp-proxy.php';

$astroOrigin = bdlp_astro_origin();
$publicBase = bdlp_public_base();
$basePath = bdlp_base_path();
$astroPath = bdlp_requested_astro_path();
$target = $astroOrigin . $astroPath;
if ($queryString !== '') {
	$target .= '?' . $queryString;
}

if (bdlp_ensure_astro_running($root, $startLock)) {
	bdlp_proxy_request($target, $astroOrigin, $publicBase, $basePath);
}

$entryUrl = rtrim($publicBase, '/') . '/business-overview/';
require $root . DIRECTORY_SEPARATOR . 'views' . DIRECTORY_SEPARATOR . 'starting.php';
