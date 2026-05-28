import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("content repurposing engine saves every generated asset with source lineage", () => {
	const nav = read("src/data/bdlp.ts");
	const shell = read("src/layouts/AppShell.astro");
	const page = read("src/pages/repurposing-engine.astro");
	const route = read("src/pages/api/repurposing/generate.ts");
	const engine = read("src/server/repurposing-engine.ts");
	const analyticsPanel = read("src/components/AnalyticsFeedbackPanel.astro");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "repurposing-engine"/);
	assert.match(shell, /"repurposing-engine"/);
	assert.match(page, /data-repurpose-form/);
	assert.match(page, /source_key/);
	assert.match(page, /data-repurpose-source-preview/);
	assert.match(page, /data-repurpose-studio-source-title/);
	assert.match(page, /data-channel-node="linkedin"/);
	assert.match(page, /Package includes/);
	assert.match(page, /getAnalyticsRecommendation/);
	assert.match(page, /AnalyticsFeedbackPanel/);
	assert.match(analyticsPanel, /Content to repurpose next/);
	assert.match(page, /\/api\/repurposing\/generate/);
	assert.match(route, /contextGateResponse/);
	assert.match(route, /generateRepurposedContent/);

	for (const expected of [
		"CREATE TABLE IF NOT EXISTS repurposed_assets",
		"CREATE TABLE IF NOT EXISTS repurposing_runs",
		"saveRepurposedAsset",
		"saveRepurposingRun",
		"getRepurposedAssets",
		"getRepurposingRuns",
		"getRepurposingSourceOptions",
		"generateRepurposedContent",
		"saveNewsletterDraft",
		"saveSocialContentItem",
		"saveBlogDraft",
		"newsletter",
		"linkedin_angle",
		"x_post",
		"threads_thread",
		"image_prompt_set",
		"website_faq_snippet",
		"package_id",
		"preview: shortText",
		"linkedinAngles(source).forEach",
		"Array.from({ length: 5 }",
		"FAQ/snippet",
	]) {
		assert.match(engine, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.match(css, /\.bdlp-repurpose-hero/);
	assert.match(css, /\.bdlp-repurpose-studio/);
	assert.match(css, /\.bdlp-repurpose-flow/);
	assert.match(css, /\.bdlp-repurpose-output-lane/);
	assert.match(css, /\.bdlp-repurpose-output-item/);
	assert.match(css, /\.bdlp-repurpose-source-preview/);
	assert.match(css, /\.bdlp-repurpose-checklist/);
	assert.match(css, /\.bdlp-repurpose-prompt-panel/);
	assert.match(css, /\.bdlp-repurpose-history-grid/);
	assert.match(css, /\.bdlp-analytics-feedback-panel/);
});

test("repurposing package has exact output counts and first-class run storage", () => {
	const engine = read("src/server/repurposing-engine.ts");

	assert.match(engine, /const items: RepurposingResultItem\[\] = \[\]/);
	assert.match(engine, /const assets: RepurposedAsset\[\] = \[\]/);
	assert.match(engine, /assets\.push\(newsletterAsset\)/);
	assert.match(engine, /assets\.push\(threadAsset\)/);
	assert.match(engine, /assets\.push\(promptAsset\)/);
	assert.match(engine, /assets\.push\(faqAsset\)/);
	assert.match(engine, /saveRepurposingRun\(\{ source, items, assets, summary \}\)/);
	assert.match(engine, /package_id: run\.id/);

	const linkedInLoop = engine.match(/linkedinAngles\(source\)\.forEach\([\s\S]*?items\.push\(\{[\s\S]*?asset_type: "linkedin_angle"[\s\S]*?\}\);[\s\S]*?\}\);/);
	const xLoop = engine.match(/xPosts\(source\)\.forEach\([\s\S]*?items\.push\(\{[\s\S]*?asset_type: "x_post"[\s\S]*?\}\);[\s\S]*?\}\);/);
	assert.ok(linkedInLoop, "LinkedIn angles should save and return generated items");
	assert.ok(xLoop, "X posts should save and return generated items");
	assert.match(engine, /const angles = \[[\s\S]*"Contrarian angle"/);
	assert.match(engine, /Array\.from\(\{ length: 5 \}/);
	assert.match(engine, /const summary = `Repurposed "\$\{source\.title\}" into \$\{items\.length\} saved review items plus an image prompt set\.`/);
});

test("repurposing UI exposes source preview, output checklist, prompts, and package history", () => {
	const page = read("src/pages/repurposing-engine.astro");
	const css = read("src/styles/app-pages.css");

	for (const expected of [
		"getRepurposingRuns",
		"data-repurpose-source-select",
		"data-repurpose-source-preview",
		"data-repurpose-source-title",
		"data-repurpose-source-meta",
		"data-repurpose-studio-source-title",
		"data-repurpose-studio-source-meta",
		"data-channel-node=\"newsletter\"",
		"data-channel-node=\"linkedin\"",
		"data-channel-node=\"x\"",
		"data-channel-node=\"threads\"",
		"data-channel-node=\"image\"",
		"data-channel-node=\"blog\"",
		"channelLabel(channel)",
		"updateChannelMap(result)",
		"1 newsletter draft",
		"5 LinkedIn angle posts",
		"5 short X posts",
		"1 Threads thread",
		"1 image prompt set",
		"1 website FAQ/snippet draft",
		"recentRuns.map",
		"class=\"is-package\"",
	]) {
		assert.match(page, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.match(css, /\.bdlp-repurpose-source-preview/);
	assert.match(css, /\.bdlp-repurpose-source-node/);
	assert.match(css, /\.bdlp-repurpose-flow article\.is-filled/);
	assert.match(css, /\.bdlp-repurpose-output-lane-header/);
	assert.match(css, /\.bdlp-repurpose-checklist/);
	assert.match(css, /\.bdlp-repurpose-history article\.is-package/);
});
