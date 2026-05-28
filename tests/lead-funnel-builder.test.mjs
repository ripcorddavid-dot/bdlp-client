import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("lead funnel builder creates lead magnets and analytics feedback loop", () => {
	const nav = read("src/data/bdlp.ts");
	const shell = read("src/layouts/AppShell.astro");
	const page = read("src/pages/lead-funnel-builder.astro");
	const generator = read("src/server/funnel-builder.ts");
	const generateRoute = read("src/pages/api/funnels/generate.ts");
	const analyticsRoute = read("src/pages/api/funnels/analytics.ts");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "lead-funnel-builder"/);
	assert.match(shell, /"lead-funnel-builder"/);
	assert.match(page, /data-funnel-form/);
	assert.match(page, /data-funnel-analytics-form/);
	assert.match(page, /What should we create next\?/);
	assert.match(page, /data-funnel-recommendation-best-channel/);
	assert.match(page, /data-funnel-recommendation-cta/);
	assert.match(page, /data-funnel-recommendation-repurpose/);

	for (const expected of [
		"name=\"landing_page_idea\"",
		"name=\"lead_magnet_title\"",
		"name=\"email_signup_cta\"",
		"name=\"views\"",
		"name=\"clicks\"",
		"name=\"email_opens\"",
		"name=\"replies\"",
		"name=\"conversions\"",
		"name=\"source_url\"",
		"/api/funnels/generate",
		"/api/funnels/analytics",
	]) {
		assert.match(page, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	for (const expected of [
		"CREATE TABLE IF NOT EXISTS lead_funnels",
		"CREATE TABLE IF NOT EXISTS funnel_analytics",
		"generateLeadFunnelPackage",
		"saveFunnelAnalytics",
		"getAnalyticsRecommendation",
		"saveBlogDraft",
		"saveNewsletterDraft",
		"saveSocialContentItem",
		"Landing page idea",
		"Welcome email",
		"Follow-up email",
		"Blog promo",
		"social_item_ids",
		"conversion_rate",
		"suggested_channels",
		"best_performing_channel",
		"best_source_url",
		"next_thing_to_create",
		"underperforming_cta",
		"content_to_repurpose_next",
		"content_to_repurpose_next_id",
		"getCalendarItems(160)",
	]) {
		assert.match(generator, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.match(generateRoute, /contextGateResponse/);
	assert.match(generateRoute, /generateLeadFunnelPackage/);
	assert.match(analyticsRoute, /saveFunnelAnalytics/);
	assert.match(analyticsRoute, /getAnalyticsRecommendation/);

	assert.match(css, /\.bdlp-funnel-hero/);
	assert.match(css, /\.bdlp-funnel-feedback-grid/);
	assert.match(css, /\.bdlp-funnel-recommendation/);
	assert.match(css, /\.bdlp-funnel-metric-grid/);
	assert.match(css, /\.bdlp-analytics-feedback-panel/);
});
