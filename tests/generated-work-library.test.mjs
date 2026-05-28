import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("generated work library unifies packages and item operational state", () => {
	const nav = read("src/data/bdlp.ts");
	const shell = read("src/layouts/AppShell.astro");
	const page = read("src/pages/generated-work-library.astro");
	const server = read("src/server/generated-work-library.ts");
	const calendarDb = read("src/server/content-calendar-db.ts");
	const calendarPage = read("src/pages/content-calendar.astro");
	const approvedPage = read("src/pages/approved-content-calendar.astro");
	const readinessPage = read("src/pages/marketing-readiness.astro");
	const analyticsPanel = read("src/components/AnalyticsFeedbackPanel.astro");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "generated-work-library"/);
	assert.match(shell, /"generated-work-library"/);
	assert.match(page, /getGeneratedWorkLibrary/);
	assert.match(page, /Generated Packages/);
	assert.match(page, /All Saved Items/);
	assert.match(page, /source_count/);
	assert.match(page, /approval_blocker_count/);
	assert.match(page, /AnalyticsFeedbackPanel/);

	for (const expected of [
		"getAutomationRecipeRuns",
		"getLeadFunnels",
		"getRepurposingRuns",
		"getRepurposedAssets",
		"groupCampaignPackages",
		"groupManualPackages",
		"source_reference_count",
		"failed_count",
		"published_count",
	]) {
		assert.match(server, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	for (const expected of [
		"origin_label",
		"origin_type",
		"package_label",
		"source_count",
		"approval_blocker_count",
		"originForItem",
	]) {
		assert.match(calendarDb, new RegExp(expected));
	}

	assert.match(calendarPage, /Generated Library/);
	assert.match(calendarPage, /data-calendar-simulate-publish/);
	assert.match(calendarPage, /data-calendar-simulator-layer/);
	assert.match(calendarPage, /renderSimulator/);
	assert.match(calendarPage, /package_label/);
	assert.match(calendarPage, /approval_blocker_count/);
	assert.match(calendarPage, /AnalyticsFeedbackPanel/);
	assert.match(approvedPage, /getAnalyticsRecommendation/);
	assert.match(approvedPage, /AnalyticsFeedbackPanel/);
	assert.match(readinessPage, /getAnalyticsRecommendation/);
	assert.match(readinessPage, /AnalyticsFeedbackPanel/);
	assert.match(analyticsPanel, /Analytics Feedback Loop/);
	assert.match(analyticsPanel, /Best performing channel/);
	assert.match(analyticsPanel, /Underperforming CTA/);
	assert.match(analyticsPanel, /Content to repurpose next/);

	assert.match(css, /\.bdlp-library-hero/);
	assert.match(css, /\.bdlp-library-package-grid/);
	assert.match(css, /\.bdlp-library-table-row/);
	assert.match(css, /\.bdlp-calendar-origin-strip/);
	assert.match(css, /\.bdlp-analytics-feedback-panel/);
});
