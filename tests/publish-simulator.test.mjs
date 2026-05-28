import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("publish simulator previews live publishing effects without sending or posting", () => {
	const simulator = read("src/server/publish-simulator.ts");
	const route = read("src/pages/api/publish-simulator/[id].ts");
	const approvedPage = read("src/pages/approved-content-calendar.astro");
	const css = read("src/styles/app-pages.css");

	for (const expected of [
		"buildPublishSimulation",
		"getWebsiteConnection",
		"getPublisherConnections",
		"getActiveNewsletterSubscribers",
		"wordpress_post_create",
		"smtp_send",
		"n8n_callbacks",
		"would_mark",
		"mark-published",
		"mark-failed",
		"<stored SMTP app password>",
	]) {
		assert.match(simulator, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.match(route, /authorizeAutomationRequest/);
	assert.match(route, /getCurrentUser/);
	assert.match(route, /\/api\/publish-simulator\/:id/);
	assert.match(route, /buildPublishSimulation/);

	assert.match(approvedPage, /data-approved-simulate-publish/);
	assert.match(approvedPage, /data-approved-simulator-layer/);
	assert.match(approvedPage, /renderSimulator/);
	assert.match(approvedPage, /\/api\/publish-simulator\//);
	assert.match(approvedPage, /No live publish or send happened/);

	assert.match(css, /\.bdlp-approved-simulator-modal/);
	assert.match(css, /\.bdlp-approved-simulator-grid/);
	assert.match(css, /\.bdlp-approved-simulator-payload/);
});
