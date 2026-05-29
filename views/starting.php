<?php

/** @var string $entryUrl */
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
		<meta http-equiv="refresh" content="5;url=<?php echo htmlspecialchars($entryUrl, ENT_QUOTES, 'UTF-8'); ?>">
	</head>
	<body>
		<main>
			<p>BDLP XAMPP Front Door</p>
			<h1>Starting BDLP Client</h1>
			<p>XAMPP is trying to start the Astro app in the background. This page will retry automatically.</p>
			<p>If it does not open, double-click <strong>BDLP-Start.cmd</strong> in the project folder, then open the link below.</p>
			<p><a href="<?php echo htmlspecialchars($entryUrl, ENT_QUOTES, 'UTF-8'); ?>">Open BDLP Client</a></p>
			<code><?php echo htmlspecialchars($entryUrl, ENT_QUOTES, 'UTF-8'); ?></code>
		</main>
	</body>
</html>
