import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("automation recipes provide runnable workflows with mindmaps", () => {
	const nav = read("src/data/bdlp.ts");
	const shell = read("src/layouts/AppShell.astro");
	const page = read("src/pages/automation-recipes.astro");
	const route = read("src/pages/api/automation-recipes/run.ts");
	const server = read("src/server/automation-recipes.ts");
	const analyticsPanel = read("src/components/AnalyticsFeedbackPanel.astro");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "automation-recipes"/);
	assert.match(shell, /"automation-recipes"/);
	assert.match(route, /contextGateResponse/);
	assert.match(route, /runAutomationRecipe/);

	for (const expected of [
		"weekly-blog-newsletter",
		"news-reaction-campaign",
		"product-service-awareness",
		"abandoned-lead-follow-up",
		"monthly-authority-report",
		"social-only-nurture",
		"CREATE TABLE IF NOT EXISTS automation_recipe_runs",
		"getAutomationRecipes",
		"getAutomationRecipeRuns",
		"runAutomationRecipe",
		"generateCampaignPackage",
		"saveNewsletterDraft",
		"saveSocialContentItem",
		"mindmap",
		"exact_item_count",
		"output_counts",
		"generated_items",
		"recentDuplicateRun",
		"automation_request",
		"allow_duplicate",
	]) {
		assert.match(server, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	for (const expected of [
		"data-recipe-card",
		"data-recipe-select",
		"data-recipe-detail",
		"data-automation-recipe-form",
		"data-recipe-output-list",
		"data-recipe-preflight",
		"data-recipe-preflight-count",
		"data-recipe-preflight-payload",
		"data-recipe-run-again",
		"Selected Workflow Mindmap",
		"Recipe Library",
		"AnalyticsFeedbackPanel",
		"/api/automation-recipes/run",
		"recipeJson",
		"payloadSignature(payload)",
		"Run Again With Same Settings",
		"This exact recipe already ran",
		"payload.allow_duplicate = allowDuplicateRun",
		"already saved",
	]) {
		assert.match(page, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	for (const [id, count] of [
		["weekly-blog-newsletter", 2],
		["news-reaction-campaign", 5],
		["product-service-awareness", 5],
		["abandoned-lead-follow-up", 6],
		["monthly-authority-report", 4],
		["social-only-nurture", 3],
	]) {
		const recipeBlock = server.match(new RegExp(`id: "${id}"[\\s\\S]*?exact_item_count: ${count},[\\s\\S]*?output_counts: \\{[\\s\\S]*?\\}`));
		assert.ok(recipeBlock, `${id} should publish exact output counts`);
	}

	assert.match(css, /\.bdlp-recipes-hero/);
	assert.match(css, /\.bdlp-recipe-mini-map/);
	assert.match(css, /\.bdlp-recipe-mindmap/);
	assert.match(css, /\.bdlp-recipe-node\.is-trigger/);
	assert.match(css, /\.bdlp-recipe-node\.is-measure/);
	assert.match(css, /\.bdlp-recipe-output-item/);
	assert.match(css, /\.bdlp-recipe-count-strip/);
	assert.match(css, /\.bdlp-recipe-preflight/);
	assert.match(css, /\.bdlp-recipe-history-links/);
	assert.match(css, /\.bdlp-analytics-feedback-panel/);
	assert.match(analyticsPanel, /Best performing channel/);
	assert.match(analyticsPanel, /Content to repurpose next/);
	assert.match(analyticsPanel, /data-analytics-repurpose-link/);
});

test("every automation recipe has a non-empty mindmap and output list", () => {
	const server = read("src/server/automation-recipes.ts");

	for (const id of [
		"weekly-blog-newsletter",
		"news-reaction-campaign",
		"product-service-awareness",
		"abandoned-lead-follow-up",
		"monthly-authority-report",
		"social-only-nurture",
	]) {
		const recipeBlock = server.match(new RegExp(`id: "${id}"[\\s\\S]*?mindmap: \\[([\\s\\S]*?)\\],\\n\\t\\},`));
		assert.ok(recipeBlock, `${id} should define a mindmap`);
		assert.match(recipeBlock[0], /outputs: \[[\s\S]*?\]/, `${id} should define outputs`);
		assert.ok((recipeBlock[1].match(/stage:/g) || []).length >= 6, `${id} should have at least six mindmap nodes`);
	}
});
