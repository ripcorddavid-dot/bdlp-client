import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("campaign builder creates connected campaign packages from existing content tables", () => {
	const nav = read("src/data/bdlp.ts");
	const page = read("src/pages/campaign-builder.astro");
	const api = read("src/pages/api/campaigns/generate.ts");
	const generator = read("src/server/campaign-builder.ts");
	const shell = read("src/layouts/AppShell.astro");
	const css = read("src/styles/app-pages.css");

	assert.match(nav, /key: "campaign-builder"/);
	assert.match(shell, /"campaign-builder"/);
	assert.match(page, /data-campaign-form/);
	assert.match(page, /name="goal"/);
	assert.match(page, /name="offer"/);
	assert.match(page, /name="persona_id"/);
	assert.match(page, /name="topic"/);
	assert.match(page, /name="channels"/);
	assert.match(page, /name="start_date"/);
	assert.match(page, /name="end_date"/);
	assert.match(page, /name="cta"/);
	assert.match(page, /\/api\/campaigns\/generate/);
	assert.match(api, /generateCampaignPackage/);
	assert.match(api, /contextGateResponse/);

	for (const expected of [
		"saveBlogDraft",
		"saveNewsletterDraft",
		"saveSocialContentItem",
		"sourceReferenceDataJson",
		"sourceReferenceText",
		"image_prompt",
		"scheduled_at",
		"CampaignPackageResult",
		"blog_draft_ids",
		"newsletter_draft_ids",
		"social_content_item_ids",
	]) {
		assert.match(generator, new RegExp(expected));
	}

	assert.match(css, /\.bdlp-campaign-builder-grid/);
	assert.match(css, /\.bdlp-campaign-output-item/);
});
