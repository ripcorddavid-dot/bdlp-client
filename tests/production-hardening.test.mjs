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
	for (const ignored of ["ai-video-worker", "tools/n8n-master", "tools/node-v24.15.0-win-x64", ".wordpress-sandbox", ".codex*"]) {
		assert.match(dockerignore, new RegExp(ignored.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
});

test("production environment example defaults are locked down", () => {
	const envExample = read(".env.example");

	assert.match(envExample, /^BDLP_REQUIRE_AUTH=true$/m);
	assert.match(envExample, /^BDLP_SECRET_KEY=$/m);
	assert.match(envExample, /^BDLP_N8N_TOKEN=$/m);
	assert.match(envExample, /^BDLP_TIMEZONE=Africa\/Johannesburg$/m);
	assert.match(envExample, /^BDLP_GENERATE_SOCIAL_IMAGES=false$/m);
});

test("wordpress publishing route accepts only session or automation-token callers", () => {
	const middleware = read("src/middleware.ts");
	const publishRoute = read("src/pages/api/wordpress/blogs/[id]/publish.ts");
	const workflow = JSON.parse(read("n8n-local/workflows/bdlp-content-handoff.workflow.json"));
	const publishNode = workflow.nodes.find((node) => node.name === "Publish WordPress blog");

	assert.match(middleware, /pathname\.startsWith\("\/api\/wordpress\/blogs\/"\)/);
	assert.match(publishRoute, /authorizeAutomationRequest/);
	assert.match(publishRoute, /getCurrentUser/);
	assert.match(publishRoute, /status: 403/);
	assert.ok(publishNode, "starter workflow should include a WordPress publish node");
	assert.deepEqual(publishNode.parameters.headerParameters.parameters[0], {
		name: "x-bdlp-token",
		value: "PASTE_TOKEN_FROM_CONNECTION_MAPS",
	});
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

test("video generation is paused and hidden from the MVP production nav", () => {
	const envExample = read(".env.example");
	const nav = read("src/data/bdlp.ts");
	const appShell = read("src/layouts/AppShell.astro");
	const videoStack = read("src/server/ai-video-stack.ts");
	const videoRoute = read("src/pages/api/ai-video/jobs/index.ts");

	assert.match(envExample, /^BDLP_AI_VIDEO_PAUSED=true$/m);
	assert.match(nav, /key: "ai-video-studio"[\s\S]*hidden: true/);
	assert.match(appShell, /navItems\.filter\(\(item\) => !item\.hidden\)/);
	assert.match(videoStack, /isAiVideoGenerationPaused/);
	assert.match(videoRoute, /Video generation is paused while text and image production are being refined/);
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
	assert.match(kimiDb, /VIDEO_PROMPT: N\/A - video generation parked/);
	assert.doesNotMatch(kimiDb, /buildVideoPromptForItem/);
});

test("apache front door redirects web visitors to the requesting host, not localhost", () => {
	const frontDoor = read("index.php");
	const startScript = read("tools/bdlp-localhost-start.cmd");

	assert.match(frontDoor, /BDLP_PUBLIC_ASTRO_URL/);
	assert.match(frontDoor, /\$_SERVER\['HTTP_HOST'\]/);
	assert.match(frontDoor, /\$publicTarget/);
	assert.doesNotMatch(frontDoor, /header\('Location: ' \. \$target/);
	assert.match(startScript, /set "HOST=0\.0\.0\.0"/);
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
