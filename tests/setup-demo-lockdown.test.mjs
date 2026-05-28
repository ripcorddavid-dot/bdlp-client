import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("setup wizard and demo mode support resale onboarding", () => {
	const nav = read("src/data/bdlp.ts");
	const page = read("src/pages/setup-wizard.astro");
	const server = read("src/server/setup-wizard.ts");
	const route = read("src/pages/api/setup-wizard/demo-mode.ts");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "setup-wizard"/);
	assert.match(page, /Setup Wizard/);
	assert.match(page, /Seed Demo Mode/);
	assert.match(route, /seedDemoMode/);
	for (const expected of [
		"getSetupWizardState",
		"seedDemoMode",
		"saveBusinessProfile",
		"savePersona",
		"saveNewsletterSubscriber",
		"generateCampaignPackage",
		"WordPress publishing",
		"Email sending",
		"n8n automation token",
	]) {
		assert.match(server, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(css, /\.bdlp-setup-grid/);
	assert.match(css, /\.bdlp-setup-step/);
});

test("publish pipeline lockdown requires simulator, backup, and approval checks", () => {
	const lockdown = read("src/server/publish-lockdown.ts");
	const simulator = read("src/pages/api/publish-simulator/[id].ts");
	const wordpress = read("src/pages/api/wordpress/blogs/[id]/publish.ts");
	const newsletter = read("src/pages/api/newsletters/[id]/send-production.ts");
	const n8nNewsletter = read("src/pages/api/n8n/content/[id]/send-newsletter.ts");

	for (const expected of [
		"CREATE TABLE IF NOT EXISTS publish_preflight_checks",
		"recordPublishPreflight",
		"assertPublishLockdownReady",
		"Run the Publish Simulator dry run before live publishing",
		"Run backup:data before live publishing",
		"Approval blockers must be cleared",
		"BDLP_PUBLISH_LOCKDOWN",
	]) {
		assert.match(lockdown, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
	assert.match(simulator, /recordPublishPreflight/);
	assert.match(wordpress, /assertPublishLockdownReady/);
	assert.match(newsletter, /assertPublishLockdownReady/);
	assert.match(n8nNewsletter, /assertPublishLockdownReady/);
});
