import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("marketing readiness dashboard rolls publishing, automation, and ops checks into one screen", () => {
	const nav = read("src/data/bdlp.ts");
	const page = read("src/pages/marketing-readiness.astro");
	const analyticsPanel = read("src/components/AnalyticsFeedbackPanel.astro");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "marketing-readiness"/);
	assert.match(page, /active="marketing-readiness"/);
	assert.match(page, /Marketing Automation Readiness/);

	for (const expected of [
		"getWebsiteConnections",
		"getPublisherConnections",
		"getNewsletterSubscriberSummary",
		"getDueAutomationContent",
		"getNewsletterSendEvents",
		"getAutomationSummary",
		"getAnalyticsRecommendation",
		"countAdministrators",
		"BDLP_N8N_URL",
		"No BDLP_N8N_URL or N8N_URL is configured",
		"/healthz",
		"BDLP_BACKUP_DIR",
		"backup:data",
		"can_publish_posts",
		"smtp_host",
		"smtp_secret_present",
	]) {
		assert.match(page, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	for (const label of ["WordPress", "Email", "n8n", "Subscribers", "Due Now", "Failures", "Backup", "Admins"]) {
		assert.match(page, new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.match(css, /\.bdlp-readiness-hero/);
	assert.match(css, /\.bdlp-readiness-grid/);
	assert.match(css, /\.bdlp-readiness-card/);
	assert.match(css, /\.bdlp-readiness-open/);
	assert.match(css, /\.bdlp-analytics-feedback-panel/);
	assert.match(page, /AnalyticsFeedbackPanel/);
	assert.match(analyticsPanel, /Next thing to create/);
});
