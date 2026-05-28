import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

function read(relativePath) {
	return readFileSync(path.resolve(relativePath), "utf8");
}

test("GPT Image scaffold has prompt and editing agents wired to real context", () => {
	const server = read("src/server/marketing-image-agents.ts");
	const socialImages = read("src/server/social-image-db.ts");
	const route = read("src/pages/api/content-calendar/items/[id]/image-plan.ts");
	const calendar = read("src/pages/content-calendar.astro");
	const envExample = read(".env.example");

	for (const expected of [
		"buildMarketingImagePromptPlan",
		"buildMarketingImageEditPlan",
		"buildMarketingImageWorkflowForCalendarItem",
		"buildMarketingImageWorkflowForSocialItem",
		"buildOpenAiImageGenerationRequest",
		"buildOpenAiImageEditRequest",
		"getBusinessProfile",
		"getLatestWebsiteContext",
		"getLatestResearchJob",
		"getPersonas",
		"context_sources",
		"negative_prompt",
		"review_queue_steps",
		"images.generations",
		"images.edits",
	]) {
		assert.match(server, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.match(socialImages, /buildMarketingImageWorkflowForCalendarItem/);
	assert.match(socialImages, /buildMarketingImageWorkflowForSocialItem/);
	assert.match(socialImages, /openai_gpt_image/);
	assert.match(socialImages, /openai-gpt-image/);
	assert.match(route, /buildMarketingImageWorkflowForCalendarItem/);
	assert.match(route, /workflow/);
	assert.match(calendar, /data-calendar-image-plan/);
	assert.match(calendar, /renderImagePlan/);
	assert.match(calendar, /Image Plan/);

	for (const expected of [
		"BDLP_OPENAI_API_KEY=",
		"BDLP_OPENAI_IMAGE_API_ENABLED=false",
		"BDLP_OPENAI_IMAGE_MODEL=gpt-image-2",
		"BDLP_OPENAI_IMAGE_QUALITY=low",
		"BDLP_OPENAI_IMAGE_INPUT_FIDELITY=high",
	]) {
		assert.match(envExample, new RegExp(`^${expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "m"));
	}
});

test("prompt agent keeps generated visuals reviewable and brand safe", () => {
	const server = read("src/server/marketing-image-agents.ts");

	for (const expected of [
		"Do not include readable text",
		"Brand fit",
		"AI cleanup",
		"No-text compliance",
		"Platform crop",
		"Review readiness",
		"saved brand palette",
		"prompt agent plan",
		"BDLP_OPENAI_IMAGE_API_ENABLED=true",
		"BDLP_OPENAI_API_KEY",
	]) {
		assert.match(server, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}
});

test("marketing image generation uses only OpenAI GPT Image", () => {
	const socialImages = read("src/server/social-image-db.ts");
	const pkg = JSON.parse(read("package.json"));
	const envExample = read(".env.example");

	assert.match(envExample, /^BDLP_IMAGE_PROVIDER=openai-gpt-image$/m);
	assert.match(socialImages, /Marketing image generation now supports only OpenAI GPT Image/);
	assert.match(socialImages, /generateWithOpenAiProvider/);
	assert.match(socialImages, /https:\/\/api\.openai\.com\/v1\/images\/generations/);
	assert.doesNotMatch(socialImages, /BDLP_C[o]MFYUI_URL|getC[o]mfyUiUrl|127\.0\.0\.1:8188/);
	assert.doesNotMatch(JSON.stringify(pkg.scripts), /ai-image:/);

	assert.equal(existsSync(path.resolve("tools/ai-image-download-" + "fl" + "ux-dev.cmd")), false);
	assert.equal(existsSync(path.resolve("tools/ai-image-download-" + "qw" + "en-image.cmd")), false);
	assert.equal(existsSync(path.resolve("tools/ai-image-install-" + "fl" + "ux-controlnet.cmd")), false);
	assert.equal(existsSync(path.resolve("tools/ai-image-install-" + "fl" + "ux-repair.cmd")), false);
});

test("post generator saves GPT Image prompts without auto-spending renders", () => {
	const kimiDb = read("src/server/kimi-db.ts");
	const kimiPage = read("src/pages/kimi-workspace.astro");
	const kimiRunRoute = read("src/pages/api/kimi/jobs/[id]/run.ts");

	for (const expected of [
		"Astro will create GPT Image prompts later from the saved text drafts",
		"isDeepModel ? 3600 : 1800",
		"const finalImagePrompt",
		"image_prompt: finalImagePrompt",
		"GPT Image prompt is ready. Generate the image from the calendar when you want to spend one render.",
		"imageGenerationStatus",
	]) {
		assert.match(kimiDb, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.doesNotMatch(kimiDb, /Image and video generation are parked while the text editorial pipeline is being tested/);
	assert.doesNotMatch(kimiDb, /Image generation parked for the next image-provider pass/);

	for (const expected of [
		"waitForJob",
		"?summary=1",
		"function nextPaint",
		"wait: false",
		"generation_started=1",
		"Kimi text generation started in the background",
		"Images can be generated one at a time from the content calendar.",
		"data-kimi-generation-progress",
		"getKimiJobs(12)",
		"getKimiArtifactsForJob(selectedJob.id).slice(0, 12)",
		"function trimUi",
		"checked={[\"1\"].includes(value)}",
		"value=\"blog\" checked",
		"value=\"linkedin\" checked",
	]) {
		assert.match(kimiPage, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
	}

	assert.doesNotMatch(kimiPage, /name="generate_images"/);
	assert.doesNotMatch(kimiPage, /generateImagesForJob/);
	assert.doesNotMatch(kimiPage, /generated_images/);

	assert.match(kimiRunRoute, /activeRuns/);
	assert.match(kimiRunRoute, /startWorkerRun/);
	assert.match(kimiRunRoute, /kimi-job-worker\.mjs/);
	assert.match(kimiRunRoute, /payload\.async === true/);
	assert.match(kimiRunRoute, /status: 202/);

	const kimiJobRoute = read("src/pages/api/kimi/jobs/[id].ts");
	assert.match(kimiJobRoute, /summaryOnly/);
	assert.match(kimiJobRoute, /url\.searchParams\.get\("summary"\) === "1"/);
});
