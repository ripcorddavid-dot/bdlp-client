import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("apache front door denies source, secrets, and runtime directories", () => {
	const htaccess = read(".htaccess");

	for (const expected of [".env", "data", "node_modules", "src", "tools", "dist", ".codex", "public/uploads"]) {
		assert.match(htaccess, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(htaccess, /Require all denied/);
	assert.match(htaccess, /sqlite/);
});

test("docker build avoids Windows-only npm scripts and huge local payloads", () => {
	const dockerfile = read("Dockerfile");
	const dockerignore = read(".dockerignore");

	assert.match(dockerfile, /node node_modules\/astro\/bin\/astro\.mjs build/);
	assert.doesNotMatch(dockerfile, /RUN npm run build/);
	for (const ignored of ["tools/n8n-master", "tools/node-v24.15.0-win-x64", ".wordpress-sandbox", ".codex*"]) {
		assert.match(dockerignore, new RegExp(ignored.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
});

test("production environment example defaults are locked down", () => {
	const envExample = read(".env.example");

	assert.match(envExample, /^BDLP_REQUIRE_AUTH=true$/m);
	assert.match(envExample, /^BDLP_BASE_PATH=\/bdlp-client$/m);
	assert.match(envExample, /BDLP_ALLOWED_ORIGINS=http:\/\/localhost\/bdlp-client/);
	assert.match(envExample, /^BDLP_BACKUP_DIR=\.\/data\/backups$/m);
	assert.match(envExample, /^BDLP_SECRET_KEY=$/m);
	assert.match(envExample, /^BDLP_N8N_TOKEN=$/m);
	assert.match(envExample, /^BDLP_TIMEZONE=Africa\/Johannesburg$/m);
	assert.match(envExample, /^BDLP_GENERATE_SOCIAL_IMAGES=false$/m);
	assert.match(envExample, /^BDLP_OPENAI_IMAGE_API_ENABLED=false$/m);
	assert.match(envExample, /^BDLP_OPENAI_IMAGE_MODEL=gpt-image-2$/m);
	assert.match(envExample, /^BDLP_OPENAI_IMAGE_QUALITY=low$/m);
	assert.match(envExample, /^BDLP_IMAGE_PROVIDER=openai-gpt-image$/m);
	assert.match(envExample, /^BDLP_IMAGE_QUEUE_BATCH_LIMIT=1$/m);
});

test("operations scripts cover backups, admin recovery, and credential setup", () => {
	const pkg = JSON.parse(read("package.json"));
	const backup = read("tools/backup-bdlp-data.mjs");
	const prepare = read("tools/prepare-mvp-operations.mjs");
	const docs = read("README.md");

	assert.equal(pkg.scripts["backup:data"], "tools\\backup-bdlp-data.cmd");
	assert.equal(pkg.scripts["ops:prepare"], "tools\\prepare-mvp-operations.cmd");
	assert.match(backup, /PRAGMA wal_checkpoint\(FULL\)/);
	assert.match(backup, /BDLP_BACKUP_DIR/);
	for (const expected of [
		"BDLP_ADMIN_EMAIL",
		"BDLP_ADMIN_PASSWORD",
		"BDLP_WORDPRESS_USERNAME",
		"BDLP_WORDPRESS_APPLICATION_PASSWORD",
		"BDLP_SMTP_HOST",
		"newsletter_subscribers",
		"publisher_connections",
		"newsletter_drafts",
		"website_connections",
		"encryptSecret",
	]) {
		assert.match(prepare, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(docs, /backup administrator/);
	assert.match(docs, /backup:data/);
});

test("portable customer package can run without XAMPP or global Node", () => {
	const pkg = JSON.parse(read("package.json"));
	const start = read("BDLP-Start.cmd");
	const stop = read("BDLP-Stop.cmd");
	const status = read("BDLP-Status.cmd");
	const portableStart = read("tools/portable-start.ps1");
	const portableStop = read("tools/portable-stop.ps1");
	const portableStatus = read("tools/portable-status.ps1");
	const release = read("tools/create-portable-release.ps1");
	const productDoc = read("PORTABLE_PRODUCT.md");

	assert.equal(pkg.scripts["portable:release"], "powershell.exe -NoProfile -ExecutionPolicy Bypass -File tools\\create-portable-release.ps1");
	assert.match(start, /tools\\bdlp-xampp-start\.cmd/);
	for (const script of [stop, status]) {
		assert.match(script, /tools\\portable-/);
		assert.doesNotMatch(script, /npm install/i);
	}
	for (const expected of [
		"tools\\node.cmd",
		"dist\\server\\entry.mjs",
		"BDLP_SECRET_KEY",
		"BDLP_N8N_TOKEN",
		"Find-Port",
		"Start-Process",
		"TcpClient",
		"$RuntimeDir = Join-Path $DataDir \"runtime\"",
		"$PidPath = Join-Path $RuntimeDir \"bdlp-server.pid\"",
		"public\\uploads",
	]) {
		assert.match(portableStart, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(portableStop, /taskkill\.exe \/PID \$pidValue \/T \/F/);
	assert.match(portableStatus, /BDLP Client is running/);
	assert.match(portableStatus, /TcpClient/);
	for (const expected of [
		"BDLP-Start.cmd",
		"node_modules",
		"tools",
		"node-v24.15.0-win-x64",
		"CUSTOMER-README.md",
		"n8n-local",
		"data\\backups",
	]) {
		assert.match(release, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	for (const excluded of [".git", ".codex", "reports/", "existing `data/bdlp.sqlite`", "personal credentials"]) {
		assert.match(productDoc, new RegExp(excluded.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(productDoc, /Buy, download, unzip, run/);
	assert.match(productDoc, /No XAMPP/);
	assert.match(productDoc, /No global Node install/);
});

test("wordpress publishing route accepts only session or automation-token callers", () => {
	const middleware = read("src/middleware.ts");
	const publishRoute = read("src/pages/api/wordpress/blogs/[id]/publish.ts");
	const workflow = JSON.parse(read("n8n-local/workflows/bdlp-content-handoff.workflow.json"));
	const publishNode = workflow.nodes.find((node) => node.name === "Publish WordPress blog");

	assert.match(middleware, /isAutomationApiPath/);
	assert.match(publishRoute, /authorizeAutomationRequest/);
	assert.match(publishRoute, /getCurrentUser/);
	assert.match(publishRoute, /status: 403/);
	assert.ok(publishNode, "starter workflow should include a WordPress publish node");
	assert.deepEqual(publishNode.parameters.headerParameters.parameters[0], {
		name: "x-bdlp-token",
		value: "={{$env.BDLP_N8N_TOKEN}}",
	});
	assert.doesNotMatch(JSON.stringify(workflow), /PASTE_TOKEN_FROM_CONNECTION_MAPS/);
});

test("media uploads reject svg and uploads are served with nosniff", () => {
	const mediaDb = read("src/server/media-db.ts");
	const uploadsRoute = read("src/pages/uploads/[...path].ts");
	const allowedBlock = mediaDb.match(/const allowedMimeTypes = new Set\(\[([\s\S]*?)\]\);/);

	assert.ok(allowedBlock, "allowed MIME type list should be present");
	assert.doesNotMatch(allowedBlock[1], /image\/svg\+xml/);
	assert.match(uploadsRoute, /X-Content-Type-Options/);
	assert.match(uploadsRoute, /nosniff/);
});

test("website connection secrets support encrypted-at-rest storage", () => {
	const websiteDb = read("src/server/website-connection-db.ts");

	assert.match(websiteDb, /encryptedSecretPrefix = "bdlp:v1:"/);
	assert.match(websiteDb, /createCipheriv\("aes-256-gcm"/);
	assert.match(websiteDb, /createDecipheriv\("aes-256-gcm"/);
	assert.match(websiteDb, /BDLP_SECRET_KEY/);
	assert.match(websiteDb, /getWebsiteConnectionSecret/);
});

test("global buttons use primary fills and secondary bordered defaults", () => {
	const tokens = read("src/styles/ui-tokens.css");
	const appCss = read("src/styles/app-pages.css");
	const authCss = read("src/styles/auth-screen.css");

	assert.match(tokens, /--bdlp-button-secondary-border-width:\s*2px/);
	assert.match(appCss, /border:\s*var\(--bdlp-button-secondary-border-width\) solid var\(--bdlp-brand-secondary\)/);
	assert.match(appCss, /\.bdlp-agent-app :where\(\.button-primary[\s\S]*background:\s*var\(--bdlp-brand-primary\)/);
	assert.match(appCss, /\.bdlp-agent-app :where\(\.bdlp-link-button--secondary, \.button:not\(\.button-primary\)\)[\s\S]*color:\s*var\(--bdlp-brand-secondary\)/);
	assert.match(appCss, /\.bdlp-page-newsletter-builder \.bdlp-lead-console-actions \.button[\s\S]*var\(--bdlp-brand-secondary\)/);
	assert.match(authCss, /\.bdlp-login-card button[\s\S]*background:\s*var\(--bdlp-brand-primary/);
});

test("light theme uses softened surfaces instead of flash-white app chrome", () => {
	const tokens = read("src/styles/ui-tokens.css");
	const shellCss = read("src/styles/app-shell.css");
	const authCss = read("src/styles/auth-screen.css");

	assert.match(tokens, /--bdlp-bg:\s*#e2e9e5/);
	assert.match(tokens, /--bdlp-surface:\s*rgba\(230,\s*236,\s*232,\s*0\.96\)/);
	assert.match(tokens, /--bdlp-card-bg:\s*rgba\(226,\s*233,\s*229,\s*0\.94\)/);
	assert.match(shellCss, /linear-gradient\(180deg,\s*#dfe7e3 0%,\s*#d2ddd7 100%\)/);
	assert.match(authCss, /\.bdlp-login-card\s*{[\s\S]*background:\s*#e8eeeb/);
	assert.doesNotMatch(authCss, /\.bdlp-login-card\s*{[\s\S]*background:\s*#ffffff/);
});

test("app polish layer provides motion, toasts, status, and form feedback", () => {
	const tokens = read("src/styles/ui-tokens.css");
	const appCss = read("src/styles/app-pages.css");
	const appShell = read("src/layouts/AppShell.astro");
	const interactions = read("public/assets/bdlp-interactions.js");

	for (const expected of [
		"--bdlp-motion-fast",
		"--bdlp-motion-medium",
		"--bdlp-ease-standard",
		"--bdlp-focus-ring",
		"--bdlp-status-ready",
		"--bdlp-status-failed",
	]) {
		assert.match(tokens, new RegExp(expected));
	}
	assert.match(appCss, /prefers-reduced-motion:\s*reduce/);
	assert.match(appCss, /\.bdlp-tab-panel\.is-entering/);
	assert.match(appCss, /\.bdlp-toast-region/);
	assert.match(appCss, /\.bdlp-form-dirty-indicator/);
	assert.match(appCss, /\.bdlp-chip\[class\*="is-status-"\]/);
	assert.match(appCss, /@keyframes bdlp-skeleton-shimmer/);
	assert.match(appShell, /assets\/bdlp-interactions\.js/);
	assert.match(appShell, /assets\/bdlp-client-utils\.js/);
	assert.match(appShell, /window\.bdlpBasePath/);
	assert.match(interactions, /window\.bdlpToast\s*=\s*showToast/);
	assert.match(interactions, /new MutationObserver/);
	assert.match(interactions, /is-entering/);
	assert.match(interactions, /is-status-/);
	assert.match(interactions, /Unsaved changes/);
});

test("email publisher connections store SMTP and IMAP configuration for n8n", () => {
	const automationDb = read("src/server/automation-db.ts");
	const connectionPage = read("src/components/ConnectionChannelPage.astro");
	const profiles = read("src/data/publisher-connections.ts");
	const emailCredentialRoute = read("src/pages/api/n8n/email-connections/[id].ts");

	for (const expected of [
		"smtp_imap",
		"email_transport",
		"credentials_url",
		"imap_host",
		"imap_password",
		"smtp_host",
		"smtp_password",
		"encryptSecret",
		"getPublisherConnectionSecret",
	]) {
		assert.match(automationDb, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	for (const expected of ["name=\"smtp_host\"", "name=\"smtp_password\"", "name=\"imap_host\"", "name=\"imap_password\"", "SMTP + IMAP mailbox"]) {
		assert.match(connectionPage, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(profiles, /SMTP sends newsletters/);
	assert.match(emailCredentialRoute, /authorizeAutomationRequest/);
	assert.match(emailCredentialRoute, /getPublisherConnectionSecret/);
	assert.match(emailCredentialRoute, /Cache-Control/);
});

test("newsletter sending has subscriber suppression, test-send, and n8n SMTP routes", () => {
	const subscriberDb = read("src/server/newsletter-subscriber-db.ts");
	const mailer = read("src/server/newsletter-mailer.ts");
	const smtp = read("src/server/smtp-mailer.ts");
	const connectionPage = read("src/components/ConnectionChannelPage.astro");
	const newsletterPage = read("src/pages/newsletter-builder.astro");
	const approvedPage = read("src/pages/approved-content-calendar.astro");
	const testRoute = read("src/pages/api/newsletters/[id]/send-test.ts");
	const productionRoute = read("src/pages/api/newsletters/[id]/send-production.ts");
	const n8nRoute = read("src/pages/api/n8n/content/[id]/send-newsletter.ts");
	const workflow = JSON.parse(read("n8n-local/workflows/bdlp-content-handoff.workflow.json"));
	const sendNode = workflow.nodes.find((node) => node.name === "Send newsletter via Astro SMTP");

	for (const expected of ["newsletter_subscribers", "active", "paused", "unsubscribed", "newsletter_send_events"]) {
		assert.match(subscriberDb, new RegExp(expected));
	}
	assert.match(mailer, /getActiveNewsletterSubscribers/);
	assert.match(mailer, /To unsubscribe, reply with "Unsubscribe"/);
	assert.match(smtp, /AUTH PLAIN/);
	assert.match(connectionPage, /data-subscriber-create-form/);
	assert.match(connectionPage, /data-subscriber-update-form/);
	assert.match(newsletterPage, /data-newsletter-test-send/);
	assert.match(approvedPage, /data-approved-send-newsletter/);
	assert.match(testRoute, /sendNewsletterTest/);
	assert.match(productionRoute, /sendNewsletterToActiveSubscribers/);
	assert.match(n8nRoute, /authorizeAutomationRequest/);
	assert.match(n8nRoute, /sendNewsletterToActiveSubscribers/);
	assert.ok(sendNode, "n8n workflow should send newsletters through the Astro SMTP endpoint");
	assert.match(sendNode.parameters.url, /send-newsletter/);
});

test("approved blog publishing can target a selected WordPress website connection", () => {
	const approvedPage = read("src/pages/approved-content-calendar.astro");
	const publishRoute = read("src/pages/api/wordpress/blogs/[id]/publish.ts");
	const publisher = read("src/server/wordpress-publisher.ts");

	assert.match(approvedPage, /wordpressPublishingConnections/);
	assert.match(approvedPage, /data-approved-wordpress-connection/);
	assert.match(approvedPage, /connection_id:\s*connectionId/);
	assert.match(publishRoute, /connection_id:\s*payload\.connection_id/);
	assert.match(publisher, /getPublishConnection\(input\.connection_id\)/);
});

test("system maps page explains current app architecture beyond n8n", () => {
	const nav = read("src/data/bdlp.ts");
	const page = read("src/pages/system-maps.astro");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "system-maps"/);
	for (const expected of [
		"System Overview Mind Map",
		"AI Context Map",
		"Content Production Flow",
		"Publishing Handoff Map",
		"WordPress Target Selection Map",
		"Data State Map",
		"Media Image Map",
		"Security Operations Map",
	]) {
		assert.match(page, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	for (const expected of [
		"getAiContextReadiness",
		"getAutomationSummary",
		"getWebsiteConnections",
		"getServerEnvAny",
		"countAdministrators",
	]) {
		assert.match(page, new RegExp(expected));
	}
	assert.doesNotMatch(page, /await getSocialImageGenerationReadiness/);
	assert.match(page, /data-tab-default="overview"/);
	assert.match(css, /\.bdlp-system-mindmap-board/);
	assert.match(css, /\.bdlp-system-flow-line/);
	assert.match(css, /\.bdlp-system-wordpress-grid/);
	assert.match(css, /\.bdlp-system-data-map/);
});

test("local n8n runtime receives token and Astro URL from environment", () => {
	const compose = read("n8n-local/docker-compose.yml");
	const start = read("tools/n8n-start.cmd");
	const workflow = read("n8n-local/workflows/bdlp-content-handoff.workflow.json");
	const docs = read("n8n-local/README.md");

	assert.match(compose, /BDLP_N8N_TOKEN=\$\{BDLP_N8N_TOKEN\}/);
	assert.match(compose, /BDLP_ASTRO_URL=\$\{BDLP_ASTRO_URL:-http:\/\/127\.0\.0\.1:4321\}/);
	assert.match(start, /--env-file \.\.\\\.env up -d/);
	assert.match(workflow, /\$env\.BDLP_N8N_TOKEN/);
	assert.match(workflow, /\$env\.BDLP_ASTRO_URL/);
	assert.doesNotMatch(workflow, /PASTE_TOKEN_FROM_CONNECTION_MAPS/);
	assert.match(docs, /passes the root `\.env` into Docker Compose/);
});

test("content quality gate blocks generic or under-proofed approval", () => {
	const humanVoice = read("src/server/human-voice-score.ts");
	const newsletterDb = read("src/server/newsletter-db.ts");
	const socialDb = read("src/server/content-item-db.ts");

	for (const expected of ["scoreContentQuality", "Weak hook", "Missing proof", "CTA is unclear", "Human entertainment pass"]) {
		assert.match(humanVoice, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(newsletterDb, /status === "approved" && quality\.blockers\.length > 0/);
	assert.match(socialDb, /status === "approved" && quality\.blockers\.length > 0/);
});

test("local render stacks are removed from the production app", () => {
	const envExample = read(".env.example");
	const nav = read("src/data/bdlp.ts");
	const pkg = JSON.parse(read("package.json"));
	const socialImages = read("src/server/social-image-db.ts");

	assert.doesNotMatch(envExample, /BDLP_AI_V[I]DEO|BDLP_C[O]MFY|BDLP_W[A]N|BDLP_XF[L]UX|BDLP_IMAGE_COMPOSITOR_PY/);
	assert.doesNotMatch(nav, /ai-v[i]deo-studio|V[i]deo Studio/);
	assert.equal(pkg.scripts["ai-" + "video:start"], undefined);
	assert.equal(pkg.scripts["ai-" + "video:check"], undefined);
	const removedProviderPattern = new RegExp([
		"C[o]mfyUI",
		"F[l]ux",
		"Q[w]en",
		"G[w]en",
		"W[a]n2",
		"ai-v[i]deo-worker",
		"compose-social-" + "image",
		"BDLP_IMAGE_COMPOSITOR_PY",
	].join("|"), "i");
	assert.doesNotMatch(socialImages, removedProviderPattern);
});

test("ai production prompts prefer human, specific, entertaining copy over generic filler", () => {
	const kimiDb = read("src/server/kimi-db.ts");
	const fieldAssist = read("src/server/field-assist.ts");
	const humanVoice = read("src/server/human-voice-score.ts");

	for (const expected of [
		"human curiosity angle",
		"concrete example",
		"memorable line",
		"worth reading as a small human moment",
		"in today's digital landscape",
		"seamlessly integrate",
	]) {
		assert.match(`${kimiDb}\n${fieldAssist}\n${humanVoice}`, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.doesNotMatch(kimiDb, /buildVideoPromptForItem/);
});

test("apache front door proxies web visitors through the XAMPP mount path", () => {
	const frontDoor = read("index.php");
	const frontDoorPath = read("lib/bdlp-path.php");
	const frontDoorProxy = read("lib/bdlp-proxy.php");
	const startScript = read("tools/bdlp-localhost-start.cmd");

	assert.match(frontDoorPath, /BDLP_PUBLIC_ASTRO_URL/);
	assert.match(frontDoorPath, /\$_SERVER\['HTTP_HOST'\]/);
	assert.match(frontDoorProxy, /bdlp_rewrite_location/);
	assert.match(frontDoor, /bdlp_proxy_request/);
	assert.doesNotMatch(frontDoor, /header\('Location: ' \. \$target/);
	assert.match(startScript, /bdlp-xampp-start\.cmd/);
});

test("login is a standalone public screen and settings owns user management", () => {
	const account = read("src/pages/account.astro");
	const settings = read("src/pages/settings.astro");
	const appShell = read("src/layouts/AppShell.astro");
	const nav = read("src/data/bdlp.ts");
	const usersApi = read("src/pages/api/users/index.ts");
	const userApi = read("src/pages/api/users/[id].ts");
	const authDb = read("src/server/auth-db.ts");

	assert.match(account, /auth-screen\.css/);
	assert.doesNotMatch(account, /AppShell/);
	assert.match(account, /data-auth-endpoint=\{usersReady \? "\/api\/auth\/login" : "\/api\/auth\/setup"\}/);
	assert.match(account, /Username or Email Address/);
	assert.match(settings, /data-user-create-form/);
	assert.match(settings, /data-user-update-form/);
	assert.match(settings, /data-user-delete/);
	assert.match(settings, /name="username"/);
	assert.match(appShell, /const profileUrl = "\/settings\/"/);
	assert.match(nav, /key: "settings"/);
	assert.match(`${usersApi}\n${userApi}`, /Administrator access is required/);
	assert.match(authDb, /updateUser/);
	assert.match(authDb, /deleteUser/);
	assert.match(authDb, /users_username_idx/);
	assert.match(authDb, /verifyUserLogin\(loginInput/);
	assert.match(authDb, /Keep at least one administrator account/);
});

test("session APIs have same-origin write guard and auth rate limiting", () => {
	const middleware = read("src/middleware.ts");
	const requestSecurity = read("src/server/request-security.ts");
	const login = read("src/pages/api/auth/login.ts");
	const setup = read("src/pages/api/auth/setup.ts");

	assert.match(middleware, /validateSameOriginRequest/);
	assert.match(middleware, /isUnsafeMethod/);
	assert.match(middleware, /hasAutomationCredential/);
	assert.match(requestSecurity, /BDLP_ALLOWED_ORIGINS/);
	assert.match(requestSecurity, /sec-fetch-site/);
	assert.match(requestSecurity, /checkRateLimit/);
	assert.match(requestSecurity, /retryAfterSeconds/);
	assert.match(login, /checkRateLimit\(request, "auth-login"/);
	assert.match(login, /clearRateLimit\(request, "auth-login"/);
	assert.match(setup, /checkRateLimit\(request, "auth-setup"/);
	assert.match(setup, /clearRateLimit\(request, "auth-setup"/);
});
