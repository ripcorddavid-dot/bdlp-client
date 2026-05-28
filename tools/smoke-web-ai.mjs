const baseUrl = (process.env.BDLP_SMOKE_BASE_URL || "http://127.0.0.1:4335").replace(/\/$/, "");
const renderImage = process.env.BDLP_SMOKE_GENERATE_IMAGE === "true";
const waitForKimi = process.env.BDLP_SMOKE_WAIT_KIMI !== "false";
const startedAt = Date.now();

function dateValue(offset = 1) {
	const date = new Date();
	date.setDate(date.getDate() + offset);
	return date.toISOString().slice(0, 10);
}

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

async function requestJson(path, options = {}) {
	const started = Date.now();
	const response = await fetch(`${baseUrl}${path}`, {
		...options,
		headers: {
			"content-type": "application/json",
			...(options.headers || {}),
		},
	});
	const text = await response.text();
	let payload = {};
	try {
		payload = text ? JSON.parse(text) : {};
	} catch {
		payload = { raw: text.slice(0, 400) };
	}
	return {
		response,
		payload,
		ms: Date.now() - started,
	};
}

async function postJson(path, body) {
	return requestJson(path, {
		method: "POST",
		body: JSON.stringify(body),
	});
}

async function getJson(path) {
	return requestJson(path, { method: "GET" });
}

function expectOk(result, label) {
	assert(result.response.ok && result.payload.ok !== false, `${label} failed: ${result.response.status} ${result.payload.message || JSON.stringify(result.payload).slice(0, 300)}`);
	return result;
}

async function waitForJob(jobId, timeoutMs = 240000) {
	const deadline = Date.now() + timeoutMs;
	let last = null;
	while (Date.now() < deadline) {
		const result = expectOk(await getJson(`/api/kimi/jobs/${encodeURIComponent(jobId)}`), "Kimi job poll");
		last = result.payload;
		const status = result.payload.job?.status;
		if (status === "complete") return result;
		if (status === "failed") throw new Error(result.payload.job?.error || "Kimi job failed.");
		await new Promise((resolve) => setTimeout(resolve, 2500));
	}
	throw new Error(`Kimi job timed out. Last state: ${JSON.stringify(last?.job || last || {}).slice(0, 500)}`);
}

const page = await fetch(`${baseUrl}/kimi-workspace/`);
const html = await page.text();
assert(page.ok, `AI Writer page did not load: ${page.status}`);
assert(html.includes("data-kimi-generation-modal"), "AI Writer page is missing the generation modal.");
assert(html.includes("data-kimi-generation-progress"), "AI Writer page is missing the generation progress bar.");
assert(!html.includes("name=\"generate_images\""), "AI Writer page should not render images during text generation.");

const report = {
	ok: true,
	base_url: baseUrl,
	image_render_requested: renderImage,
	checks: [
		{ name: "ai_writer_page", status: page.status, bytes: html.length },
	],
};

const campaign = expectOk(await postJson("/api/campaigns/generate", {
	goal: "HTTP smoke-test generated marketing workflow",
	offer: "A practical AI marketing automation refinement pass",
	topic: `HTTP smoke campaign ${Date.now()}`,
	channels: ["blog", "newsletter", "linkedin", "x", "threads"],
	start_date: dateValue(1),
	end_date: dateValue(7),
	cta: "Review the generated package",
	status: "review",
}), "Campaign generator");
assert(campaign.payload.result?.items?.length >= 5, "Campaign generator did not create the expected channel package.");
report.checks.push({ name: "campaign_generator", ms: campaign.ms, items: campaign.payload.result.items.length });

const funnel = expectOk(await postJson("/api/funnels/generate", {
	landing_page_idea: "A focused HTTP smoke-test landing page idea",
	lead_magnet_title: `HTTP smoke lead magnet ${Date.now()}`,
	email_signup_cta: "Get the smoke-test checklist",
	topic: "HTTP smoke lead generation automation",
	start_date: dateValue(2),
	status: "review",
}), "Funnel generator");
assert(funnel.payload.result?.items?.length >= 6, "Funnel generator did not create the expected funnel items.");
report.checks.push({ name: "funnel_generator", ms: funnel.ms, items: funnel.payload.result.items.length });

const sourceId = campaign.payload.result?.saved?.blog_draft_ids?.[0];
assert(sourceId, "Campaign generator did not return a blog source id for repurposing.");
const repurposing = expectOk(await postJson("/api/repurposing/generate", {
	source_type: "blog",
	source_id: sourceId,
	start_date: dateValue(3),
	status: "review",
}), "Repurposing generator");
assert(repurposing.payload.result?.items?.length >= 13, "Repurposing generator did not create expected outputs.");
report.checks.push({ name: "repurposing_generator", ms: repurposing.ms, items: repurposing.payload.result.items.length });

const automation = expectOk(await postJson("/api/automation-recipes/run", {
	recipe_id: "weekly-blog-newsletter",
	topic: `HTTP smoke automation ${Date.now()}`,
	start_date: dateValue(4),
	status: "review",
}), "Automation recipe");
assert(automation.payload.result?.items?.length >= 2, "Automation recipe did not create expected outputs.");
report.checks.push({ name: "automation_recipe", ms: automation.ms, items: automation.payload.result.items.length });

const seo = expectOk(await postJson("/api/seo-content-map", {
	topic: `HTTP smoke SEO map ${Date.now()}`,
	primary_goal: "Generate a concise topical map for smoke testing.",
	audience: "Business owner testing the AI workflow",
}), "SEO content map");
assert(seo.payload.map?.id, "SEO content map did not return a saved map.");
report.checks.push({ name: "seo_content_map", ms: seo.ms, map_id: seo.payload.map.id });

const fieldAssist = expectOk(await postJson("/api/ai/field-assist", {
	label: "LinkedIn post text",
	name: "post_body",
	type: "textarea",
	page_title: "AI Writer",
	page_path: "/kimi-workspace/",
	section_title: "HTTP smoke test",
	placeholder: "Write a useful short post.",
	current_value: "",
}), "Field assist");
assert(String(fieldAssist.payload.suggestion || "").trim(), "Field assist returned an empty suggestion.");
report.checks.push({ name: "field_assist", ms: fieldAssist.ms, method: fieldAssist.payload.method });

const createJob = expectOk(await postJson("/api/kimi/jobs", {
	kind: "calendar_batch",
	channels: ["newsletter", "blog", "linkedin", "x", "threads"],
	duration_weeks: 1,
	posts_per_day: 1,
	weekdays: ["1"],
	campaign: `HTTP smoke AI writer ${Date.now()}`,
	content_mix: "balanced",
	humor_level: "light",
	use_fresh_news: "off",
	generation_notes: "Small web smoke test. Keep each draft concise, factual, and review-ready.",
}), "Kimi job create");
assert(createJob.payload.job?.id, "Kimi job create did not return a job id.");
report.checks.push({ name: "kimi_create", ms: createJob.ms, job_id: createJob.payload.job.id });

const runJob = expectOk(await postJson(`/api/kimi/jobs/${encodeURIComponent(createJob.payload.job.id)}/run`, { async: true }), "Kimi job async start");
assert(runJob.response.status === 202, `Kimi async start should return 202, got ${runJob.response.status}.`);
assert(runJob.ms < 3000, `Kimi async start took ${runJob.ms}ms, which is too slow for the browser.`);
report.checks.push({ name: "kimi_async_start", ms: runJob.ms, status: runJob.response.status });

let kimiResult = runJob;
if (waitForKimi) {
	kimiResult = await waitForJob(createJob.payload.job.id);
	const output = kimiResult.payload.job?.output || {};
	assert((output.content_items_saved || 0) >= 1, "Kimi completed without saving content calendar items.");
	report.checks.push({
		name: "kimi_complete",
		ms_since_start: Date.now() - startedAt,
		artifacts: output.artifacts_saved || 0,
		content_items: output.content_items_saved || 0,
		blogs: output.blog_drafts_saved || 0,
		newsletters: output.newsletter_drafts_saved || 0,
	});

	if (renderImage) {
		const imageItemId = output.saved_content_item_ids?.[0];
		assert(imageItemId, "Kimi output did not include a calendar item id for image generation.");
		const image = expectOk(await postJson(`/api/content-calendar/items/${encodeURIComponent(imageItemId)}/generate-image`, { force: true }), "GPT Image render");
		assert(image.payload.result?.image_url || image.payload.result?.asset?.url, "GPT Image render completed without an image URL.");
		report.checks.push({
			name: "gpt_image_render",
			ms: image.ms,
			item_id: imageItemId,
			image_url: image.payload.result.image_url || image.payload.result.asset?.url,
		});
	}
}

console.log(JSON.stringify(report, null, 2));
