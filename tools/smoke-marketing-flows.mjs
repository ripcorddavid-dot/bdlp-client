import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();
const chunksDir = path.join(root, "dist", "server", "chunks");
const smokeToken = process.env.BDLP_N8N_TOKEN || process.env.N8N_TOKEN || "bdlp-smoke-marketing-token";
process.env.BDLP_N8N_TOKEN = smokeToken;
const today = new Date();
const pad = (value) => String(value).padStart(2, "0");
const dateValue = (offset = 1) => {
	const date = new Date(today);
	date.setDate(date.getDate() + offset);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

function assert(condition, message) {
	if (!condition) throw new Error(message);
}

function findChunk(pattern) {
	assert(existsSync(chunksDir), "Build output missing. Run npm run build before smoke checks.");
	const file = readdirSync(chunksDir)
		.filter((name) => name.endsWith(".mjs"))
		.map((name) => path.join(chunksDir, name))
		.find((filename) => readFileSync(filename, "utf8").includes(pattern));
	assert(file, `Could not find built chunk containing: ${pattern}`);
	return pathToFileURL(file).href;
}

async function loadBuiltModules() {
	const [
		campaign,
		funnel,
		repurposing,
		automation,
		calendar,
		readiness,
		simulatorRoute,
	] = await Promise.all([
		import(findChunk("generateCampaignPackage as g")),
		import(findChunk("generateLeadFunnelPackage as b")),
		import(findChunk("generateRepurposedContent as g")),
		import(findChunk("runAutomationRecipe as r")),
		import(findChunk("updateCalendarItem as u")),
		import(findChunk("getAiContextReadiness as g")),
		import(findChunk("buildPublishSimulation")),
	]);
	return { campaign, funnel, repurposing, automation, calendar, readiness, simulatorRoute };
}

async function runSimulator(routeModule, itemId) {
	const route = routeModule.page();
	const url = new URL(`http://bdlp-smoke.local/api/publish-simulator/${encodeURIComponent(itemId)}`);
	const response = await route.POST({
		params: { id: itemId },
		request: new Request(url, {
			method: "POST",
			headers: {
				"content-type": "application/json",
				"x-bdlp-token": smokeToken,
			},
			body: JSON.stringify({ status: "publish", origin: "http://bdlp-smoke.local" }),
		}),
		url,
	});
	const payload = await response.json();
	assert(response.ok && payload.ok, payload.message || "Publish simulator route did not return ok.");
	assert(payload.simulation?.item?.id === itemId, "Publish simulator returned the wrong item.");
	assert(Array.isArray(payload.simulation?.would_mark), "Publish simulator did not include would_mark steps.");
	return payload.simulation;
}

const modules = await loadBuiltModules();
const readiness = modules.readiness.g();
assert(typeof readiness.score === "number", "Readiness dashboard context did not return a numeric score.");

const campaignResult = modules.campaign.g({
	goal: "Smoke-test the generated marketing workflow",
	offer: "A practical AI marketing automation refinement pass",
	topic: `Smoke test campaign ${Date.now()}`,
	channels: ["blog", "newsletter", "linkedin", "x", "threads"],
	start_date: dateValue(1),
	end_date: dateValue(7),
	cta: "Review the generated package",
	status: "review",
});
assert(campaignResult.items.length >= 5, "Campaign Builder did not create the expected channel package.");
assert(campaignResult.saved.blog_draft_ids.length >= 1, "Campaign Builder did not save a blog draft.");

const funnelResult = modules.funnel.b({
	landing_page_idea: "A focused smoke-test landing page idea",
	lead_magnet_title: `Smoke test lead magnet ${Date.now()}`,
	email_signup_cta: "Get the smoke-test checklist",
	topic: "Smoke test lead generation automation",
	start_date: dateValue(2),
	status: "review",
});
assert(funnelResult.items.length >= 6, "Lead Funnel Builder did not create the expected funnel items.");

const repurposed = modules.repurposing.g({
	source_type: "blog",
	source_id: campaignResult.saved.blog_draft_ids[0],
	start_date: dateValue(3),
	status: "review",
});
assert(repurposed.items.length >= 13, "Repurposing Engine did not save the expected repurposed review items.");
assert(repurposed.image_prompts.length >= 4, "Repurposing Engine did not return image prompts.");

const recipeSpecs = [
	["weekly-blog-newsletter", 2],
	["news-reaction-campaign", 5],
	["product-service-awareness", 5],
	["abandoned-lead-follow-up", 6],
	["monthly-authority-report", 4],
	["social-only-nurture", 3],
];
const automationResults = recipeSpecs.map(([recipeId, expectedCount], index) => {
	const result = modules.automation.r({
		recipe_id: recipeId,
		topic: `Smoke test automation recipe ${recipeId} ${Date.now()}`,
		start_date: dateValue(4 + index),
		status: "review",
	});
	assert(result.items.length === expectedCount, `${recipeId} generated ${result.items.length} items instead of ${expectedCount}.`);
	assert(result.run?.generated_items?.length === expectedCount, `${recipeId} did not save generated item links in run history.`);
	return {
		recipe_id: recipeId,
		items: result.items.length,
		expected: expectedCount,
		history_links: result.run.generated_items.length,
	};
});

const approvedItem = modules.calendar.u(campaignResult.saved.blog_draft_ids[0], { status: "approved" });
assert(approvedItem.status === "approved", "Review Calendar status update did not move the generated blog to approved.");
const approvedContext = modules.calendar.p(undefined, { statuses: ["approved"] });
assert(approvedContext.items.some((item) => item.id === approvedItem.id), "Approved Queue context does not include the generated approved blog.");

const simulation = await runSimulator(modules.simulatorRoute, approvedItem.id);

const report = {
	ok: true,
	readiness: {
		score: readiness.score,
		ready: readiness.ready,
	},
	campaign: {
		items: campaignResult.items.length,
		approved_blog_id: approvedItem.id,
	},
	funnel: {
		items: funnelResult.items.length,
	},
	repurposing: {
		items: repurposed.items.length,
		image_prompts: repurposed.image_prompts.length,
	},
	automation_recipes: automationResults,
	publish_simulator: {
		item_id: simulation.item.id,
		channel: simulation.item.channel,
		warnings: simulation.warnings.length,
		would_mark: simulation.would_mark.length,
	},
};

console.log(JSON.stringify(report, null, 2));
