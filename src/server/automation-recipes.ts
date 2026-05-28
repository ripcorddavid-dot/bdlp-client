import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { textToPoints } from "../data/bdlp";
import { generateCampaignPackage, type CampaignBuilderInput, type CampaignChannel } from "./campaign-builder";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { saveNewsletterDraft } from "./newsletter-db";
import { getPersonas } from "./persona-db";
import { saveSocialContentItem, type SocialContentChannel } from "./content-item-db";
import { sourceReferenceDataJson } from "./source-reference-utils";

export type AutomationRecipeKind = "campaign" | "follow_up";

export type AutomationRecipeInput = {
	recipe_id?: unknown;
	start_date?: unknown;
	status?: unknown;
	persona_id?: unknown;
	topic?: unknown;
	allow_duplicate?: unknown;
};

export type AutomationMindmapNode = {
	id: string;
	label: string;
	parent?: string;
	stage: "trigger" | "strategy" | "content" | "channel" | "handoff" | "measure";
};

export type AutomationRecipe = {
	id: string;
	title: string;
	description: string;
	kind: AutomationRecipeKind;
	duration_days: number;
	exact_item_count: number;
	channels: string[];
	outputs: string[];
	output_counts: Record<string, number>;
	default_topic: string;
	default_goal: string;
	default_cta: string;
	mindmap: AutomationMindmapNode[];
};

export type AutomationRecipeRun = {
	id: string;
	recipe_id: string;
	recipe_title: string;
	run_type: AutomationRecipeKind;
	item_ids_json: string;
	result_json: string;
	summary: string;
	generated_items: AutomationGeneratedItem[];
	created_at: string;
	updated_at: string;
};

export type AutomationGeneratedItem = {
	id: string;
	channel: string;
	role: string;
	title: string;
	status: string;
	scheduled_at: string;
	href: string;
};

export type AutomationRecipeResult = {
	ok: true;
	recipe: AutomationRecipe;
	run: AutomationRecipeRun;
	summary: string;
	items: AutomationGeneratedItem[];
	next_links: Array<{ label: string; href: string }>;
};

type AutomationRecipeRunRow = Omit<AutomationRecipeRun, "generated_items">;

type AutomationRunRequestAudit = {
	signature: string;
	recipe_id: string;
	persona_id: string;
	topic: string;
	start_date: string;
	status: string;
};

let db: DatabaseSync | null = null;

const recipes: AutomationRecipe[] = [
	{
		id: "weekly-blog-newsletter",
		title: "Weekly Blog + Newsletter",
		description: "Create a weekly authority article and matching newsletter draft from the same strategic angle.",
		kind: "campaign",
		duration_days: 7,
		exact_item_count: 2,
		channels: ["blog", "newsletter"],
		outputs: ["Blog draft", "Newsletter draft", "Image prompts", "Source references", "Review calendar entries"],
		output_counts: { blog: 1, newsletter: 1 },
		default_topic: "Weekly practical operations insight",
		default_goal: "Publish one useful article and one newsletter that move a best-fit buyer toward a conversation.",
		default_cta: "Book a short review",
		mindmap: [
			{ id: "root", label: "Weekly content engine", stage: "trigger" },
			{ id: "topic", label: "Choose weekly topic", parent: "root", stage: "strategy" },
			{ id: "proof", label: "Attach proof and sources", parent: "topic", stage: "strategy" },
			{ id: "blog", label: "Draft blog post", parent: "proof", stage: "content" },
			{ id: "newsletter", label: "Draft newsletter", parent: "proof", stage: "content" },
			{ id: "review", label: "Review calendar", parent: "blog", stage: "handoff" },
			{ id: "metrics", label: "Track views and clicks", parent: "newsletter", stage: "measure" },
		],
	},
	{
		id: "news-reaction-campaign",
		title: "News Reaction Campaign",
		description: "React to a timely industry signal with a blog, newsletter, and social posts grounded in saved news sources.",
		kind: "campaign",
		duration_days: 5,
		exact_item_count: 5,
		channels: ["blog", "newsletter", "linkedin", "x", "threads"],
		outputs: ["News-backed blog", "Newsletter", "LinkedIn post", "X post", "Threads post", "Image prompts"],
		output_counts: { blog: 1, newsletter: 1, linkedin: 1, x: 1, threads: 1 },
		default_topic: "Industry news reaction",
		default_goal: "Turn one timely market signal into a useful buyer-facing point of view.",
		default_cta: "Ask us what this means for your workflow",
		mindmap: [
			{ id: "root", label: "News signal", stage: "trigger" },
			{ id: "angle", label: "BDLP point of view", parent: "root", stage: "strategy" },
			{ id: "source", label: "Source references", parent: "angle", stage: "strategy" },
			{ id: "blog", label: "Reaction blog", parent: "source", stage: "content" },
			{ id: "email", label: "Newsletter note", parent: "source", stage: "content" },
			{ id: "social", label: "Social reactions", parent: "angle", stage: "channel" },
			{ id: "approve", label: "Human approval", parent: "social", stage: "handoff" },
		],
	},
	{
		id: "product-service-awareness",
		title: "Product/Service Awareness Campaign",
		description: "Introduce one offer with a full channel set that explains the problem, proof, and CTA.",
		kind: "campaign",
		duration_days: 14,
		exact_item_count: 5,
		channels: ["blog", "newsletter", "linkedin", "x", "threads"],
		outputs: ["Offer blog", "Newsletter", "LinkedIn", "X", "Threads", "Image prompts"],
		output_counts: { blog: 1, newsletter: 1, linkedin: 1, x: 1, threads: 1 },
		default_topic: "Product or service awareness",
		default_goal: "Make one offer easier to understand for the right buyer.",
		default_cta: "Request a fit review",
		mindmap: [
			{ id: "root", label: "Offer", stage: "trigger" },
			{ id: "buyer", label: "Best-fit buyer", parent: "root", stage: "strategy" },
			{ id: "pain", label: "Pain and objections", parent: "buyer", stage: "strategy" },
			{ id: "proof", label: "Proof assets", parent: "pain", stage: "strategy" },
			{ id: "longform", label: "Blog + newsletter", parent: "proof", stage: "content" },
			{ id: "social", label: "Social awareness", parent: "proof", stage: "channel" },
			{ id: "calendar", label: "Scheduled review queue", parent: "social", stage: "handoff" },
		],
	},
	{
		id: "abandoned-lead-follow-up",
		title: "Abandoned Lead Follow-up",
		description: "Create a practical follow-up sequence for leads who showed interest but did not take the next step.",
		kind: "follow_up",
		duration_days: 6,
		exact_item_count: 6,
		channels: ["newsletter", "linkedin", "x", "threads"],
		outputs: ["Email 1", "Email 2", "Email 3", "LinkedIn reminder", "X reminder", "Threads reminder"],
		output_counts: { newsletter: 3, linkedin: 1, x: 1, threads: 1 },
		default_topic: "Abandoned lead follow-up",
		default_goal: "Bring a warm lead back with proof, clarity, and a small next step.",
		default_cta: "Reply with the workflow you want reviewed",
		mindmap: [
			{ id: "root", label: "Lead paused", stage: "trigger" },
			{ id: "reason", label: "Likely objection", parent: "root", stage: "strategy" },
			{ id: "email1", label: "Helpful reminder", parent: "reason", stage: "content" },
			{ id: "email2", label: "Proof follow-up", parent: "email1", stage: "content" },
			{ id: "email3", label: "Final useful next step", parent: "email2", stage: "content" },
			{ id: "social", label: "Soft social nurture", parent: "reason", stage: "channel" },
			{ id: "review", label: "Review before send", parent: "social", stage: "handoff" },
		],
	},
	{
		id: "monthly-authority-report",
		title: "Monthly Authority Report",
		description: "Compile a monthly proof-led report with long-form, newsletter, and authority social support.",
		kind: "campaign",
		duration_days: 30,
		exact_item_count: 4,
		channels: ["blog", "newsletter", "linkedin", "threads"],
		outputs: ["Report blog", "Newsletter report", "LinkedIn authority post", "Threads summary", "Image prompts"],
		output_counts: { blog: 1, newsletter: 1, linkedin: 1, threads: 1 },
		default_topic: "Monthly authority report",
		default_goal: "Summarize the month with useful proof, buyer implications, and next-step recommendations.",
		default_cta: "Schedule a monthly systems review",
		mindmap: [
			{ id: "root", label: "Monthly signals", stage: "trigger" },
			{ id: "themes", label: "Themes and proof", parent: "root", stage: "strategy" },
			{ id: "report", label: "Authority report", parent: "themes", stage: "content" },
			{ id: "newsletter", label: "Executive email", parent: "themes", stage: "content" },
			{ id: "social", label: "Authority snippets", parent: "report", stage: "channel" },
			{ id: "publish", label: "Approve and publish", parent: "social", stage: "handoff" },
			{ id: "learn", label: "Analytics feedback", parent: "publish", stage: "measure" },
		],
	},
	{
		id: "social-only-nurture",
		title: "Social-only Nurture Sequence",
		description: "Create a lightweight social sequence for staying visible without producing a new long-form asset.",
		kind: "campaign",
		duration_days: 10,
		exact_item_count: 3,
		channels: ["linkedin", "x", "threads"],
		outputs: ["LinkedIn nurture", "X nurture", "Threads nurture", "Image prompts", "Review calendar entries"],
		output_counts: { linkedin: 1, x: 1, threads: 1 },
		default_topic: "Social-only nurture sequence",
		default_goal: "Stay visible with practical reminders, buyer education, and low-friction CTAs.",
		default_cta: "Save this and check one workflow this week",
		mindmap: [
			{ id: "root", label: "Nurture theme", stage: "trigger" },
			{ id: "buyer", label: "Buyer friction", parent: "root", stage: "strategy" },
			{ id: "linkedin", label: "LinkedIn angle", parent: "buyer", stage: "channel" },
			{ id: "x", label: "X short post", parent: "buyer", stage: "channel" },
			{ id: "threads", label: "Threads mini-story", parent: "buyer", stage: "channel" },
			{ id: "review", label: "Review calendar", parent: "linkedin", stage: "handoff" },
			{ id: "metrics", label: "Replies and clicks", parent: "threads", stage: "measure" },
		],
	},
];

function openAutomationDb(): DatabaseSync {
	if (db) return db;
	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS automation_recipe_runs (
			id TEXT PRIMARY KEY,
			recipe_id TEXT NOT NULL DEFAULT '',
			recipe_title TEXT NOT NULL DEFAULT '',
			run_type TEXT NOT NULL DEFAULT 'campaign',
			item_ids_json TEXT NOT NULL DEFAULT '[]',
			result_json TEXT NOT NULL DEFAULT '{}',
			summary TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS automation_recipe_runs_updated_idx
			ON automation_recipe_runs (updated_at DESC);
	`);
	return db;
}

function cleanText(value: unknown, maxLength = 1000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, maxLength);
}

function oneLine(value: unknown, maxLength = 220): string {
	return cleanText(value, maxLength).replace(/\s+/g, " ").trim();
}

function escapeHtml(value: unknown): string {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function normalizeStatus(value: unknown): "draft" | "review" {
	return String(value || "").trim() === "draft" ? "draft" : "review";
}

function boolFlag(value: unknown): boolean {
	return value === true || value === "true" || value === "1" || value === 1;
}

function normalizeRecipeKind(value: unknown): AutomationRecipeKind {
	const kind = String(value || "").trim();
	return ["campaign", "follow_up"].includes(kind) ? (kind as AutomationRecipeKind) : "campaign";
}

function requestAudit(input: {
	recipe: AutomationRecipe;
	persona_id?: unknown;
	topic: string;
	start: Date;
	status: "draft" | "review";
}): AutomationRunRequestAudit {
	const audit = {
		recipe_id: input.recipe.id,
		persona_id: oneLine(input.persona_id, 80),
		topic: oneLine(input.topic, 180),
		start_date: dateValue(input.start),
		status: input.status,
	};
	return {
		...audit,
		signature: JSON.stringify(audit),
	};
}

function recentDuplicateRun(signature: string): AutomationRecipeRun | null {
	const rows = openAutomationDb()
		.prepare(`
			SELECT * FROM automation_recipe_runs
			WHERE datetime(created_at) >= datetime('now', '-10 minutes')
			ORDER BY datetime(created_at) DESC, rowid DESC
			LIMIT 20
		`)
		.all() as AutomationRecipeRunRow[];
	for (const row of rows) {
		try {
			const parsed = JSON.parse(row.result_json || "{}") as { automation_request?: { signature?: string } };
			if (parsed.automation_request?.signature === signature) return runFromRow(row);
		} catch {
			continue;
		}
	}
	return null;
}

function runFromRow(row: AutomationRecipeRunRow): AutomationRecipeRun {
	let generatedItems: AutomationGeneratedItem[] = [];
	try {
		const parsed = JSON.parse(row.result_json || "{}") as { items?: Array<Partial<AutomationGeneratedItem> & { content_type?: string; asset_type?: string }> };
		generatedItems = Array.isArray(parsed.items)
			? parsed.items
				.map((item) => {
					const id = oneLine(item.id, 100);
					const channel = oneLine(item.channel, 40);
					if (!id || !channel) return null;
					return {
						id,
						channel,
						role: oneLine(item.role || item.content_type || item.asset_type || channel, 100),
						title: oneLine(item.title, 220) || `${channel} item`,
						status: oneLine(item.status, 40) || "review",
						scheduled_at: oneLine(item.scheduled_at, 80),
						href: oneLine(item.href, 260) || itemHref(channel, id),
					};
				})
				.filter((item): item is AutomationGeneratedItem => Boolean(item))
			: [];
	} catch {
		generatedItems = [];
	}
	return {
		...row,
		run_type: normalizeRecipeKind(row.run_type),
		generated_items: generatedItems,
	};
}

function addDays(value: Date, days: number): Date {
	const date = new Date(value);
	date.setDate(date.getDate() + days);
	return date;
}

function parseDate(value: unknown, fallback: Date): Date {
	const raw = String(value || "").trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
		const parsed = new Date(`${raw}T00:00:00`);
		if (!Number.isNaN(parsed.getTime())) return parsed;
	}
	return fallback;
}

function dateValue(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateTimeValue(date: Date, hour: number, minute = 0): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${dateValue(date)} ${pad(hour)}:${pad(minute)}:00`;
}

function firstPoint(value: string, fallback: string): string {
	return textToPoints(value)[0] || fallback;
}

function saveAutomationRun(input: {
	recipe: AutomationRecipe;
	items: AutomationGeneratedItem[];
	result: unknown;
	summary: string;
}): AutomationRecipeRun {
	const id = randomUUID();
	openAutomationDb().prepare(`
		INSERT INTO automation_recipe_runs (
			id, recipe_id, recipe_title, run_type, item_ids_json, result_json, summary, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		id,
		input.recipe.id,
		input.recipe.title,
		input.recipe.kind,
		JSON.stringify(input.items.map((item) => item.id)),
		JSON.stringify(input.result),
		input.summary,
	);
	const row = openAutomationDb().prepare("SELECT * FROM automation_recipe_runs WHERE id = ?").get(id) as AutomationRecipeRunRow | undefined;
	if (!row) throw new Error("Automation recipe run could not be saved.");
	return runFromRow(row);
}

function itemHref(channel: string, id: string): string {
	return channel === "newsletter" ? `/newsletter-builder/?draft=${encodeURIComponent(id)}` : `/content-calendar/?item=${encodeURIComponent(id)}`;
}

function campaignItems(result: ReturnType<typeof generateCampaignPackage>): AutomationGeneratedItem[] {
	return result.items.map((item) => ({
		id: item.id,
		channel: item.channel,
		role: item.content_type,
		title: item.title,
		status: item.status,
		scheduled_at: item.scheduled_at,
		href: itemHref(item.channel, item.id),
	}));
}

function followUpEmailHtml(input: {
	title: string;
	business: string;
	topic: string;
	goal: string;
	cta: string;
	stage: string;
	pain: string;
	proof: string;
}): string {
	return `<!doctype html><html><body><section>
<p>${escapeHtml(input.business)}</p>
<h1>${escapeHtml(input.title)}</h1>
<p>This is a ${escapeHtml(input.stage)} follow-up for a lead who showed interest in ${escapeHtml(input.topic)} but did not take the next step.</p>
<h2>Why this matters</h2>
<p>${escapeHtml(input.pain)}</p>
<h2>Useful context</h2>
<p>${escapeHtml(input.proof)}</p>
<h2>Next step</h2>
<p>${escapeHtml(input.cta)}</p>
<p>Goal: ${escapeHtml(input.goal)}</p>
</section></body></html>`;
}

function followUpSocialBody(input: { channel: SocialContentChannel; topic: string; cta: string; pain: string }): string {
	if (input.channel === "x") {
		return `${input.topic}: interest usually stalls when the next step feels too big.\n\nMake the ask smaller: ${input.cta}`;
	}
	if (input.channel === "threads") {
		return `A warm lead does not always need a harder pitch.\n\nSometimes they need one clearer reason to continue, one proof point, and one small next step.\n\n${input.cta}`;
	}
	return [
		"Warm leads often pause because the next step feels vague, risky, or too time-consuming.",
		input.pain,
		`A better follow-up gives them a useful reason to re-engage without forcing a decision too early.`,
		`CTA: ${input.cta}`,
	].join("\n\n");
}

function generateFollowUpSequence(recipe: AutomationRecipe, input: AutomationRecipeInput): { summary: string; items: AutomationGeneratedItem[] } {
	const profile = getBusinessProfile();
	const persona = getPersonas().find((item) => item.id === oneLine(input.persona_id, 80)) || getPersonas()[0] || null;
	const business = oneLine(profile.business_name, 120) || "BDLP";
	const topic = oneLine(input.topic, 180) || recipe.default_topic;
	const goal = recipe.default_goal;
	const cta = recipe.default_cta;
	const status = normalizeStatus(input.status);
	const start = parseDate(input.start_date, addDays(new Date(), 1));
	const pain = firstPoint(persona?.pain_points || profile.common_objections || profile.buying_triggers, "The buyer is interested, but the next step still feels unclear.");
	const proof = firstPoint(profile.proof_assets || profile.case_studies, `${business} has saved proof and business context in the workspace.`);
	const campaign = `${recipe.title} - ${topic}`.slice(0, 180);
	const sourceReferences = [
		`Business Context | Internal workspace source | Used for ${recipe.title} offer, proof, and CTA`,
		`Persona Builder | Internal workspace source | Used for abandoned lead objections and follow-up angle`,
	].join("\n");
	const sourceReferenceData = sourceReferenceDataJson([]);
	const items: AutomationGeneratedItem[] = [];
	const emails = [
		{ title: `Follow-up 1: still useful? ${topic}`, stage: "helpful reminder", day: 0 },
		{ title: `Follow-up 2: proof before the next step`, stage: "proof and reassurance", day: 2 },
		{ title: `Follow-up 3: one small next step`, stage: "final low-pressure prompt", day: 5 },
	];

	for (const [index, email] of emails.entries()) {
		const draft = saveNewsletterDraft({
			title: email.title,
			body: followUpEmailHtml({ ...email, business, topic, goal, cta, pain, proof }),
			status,
			scheduled_at: dateTimeValue(addDays(start, email.day), 10),
			persona_id: persona?.id || "",
			campaign,
			ai_model: "astro:automation-recipes",
			source_references: sourceReferences,
			source_reference_data: sourceReferenceData,
			image_prompt: `Email header for ${business} abandoned lead follow-up ${index + 1}. Show a practical work review moment, calm tone, no readable text, no logos.`,
			image_generation_status: "none",
		});
		items.push({
			id: draft.id,
			channel: "newsletter",
			role: email.stage,
			title: draft.title,
			status: draft.status,
			scheduled_at: draft.scheduled_at,
			href: itemHref("newsletter", draft.id),
		});
	}

	for (const [index, channel] of (["linkedin", "x", "threads"] as SocialContentChannel[]).entries()) {
		const social = saveSocialContentItem({
			title: `${channel.toUpperCase()} follow-up nurture: ${topic}`,
			body: followUpSocialBody({ channel, topic, cta, pain }),
			channel,
			status,
			scheduled_at: dateTimeValue(addDays(start, index + 1), 13 + index),
			persona_id: persona?.id || "",
			campaign,
			ai_model: "astro:automation-recipes",
			source_references: sourceReferences,
			source_reference_data: sourceReferenceData,
			image_prompt: `Social reminder image for ${business} abandoned lead follow-up on ${channel}. Human business workflow moment, useful and non-salesy, no readable text.`,
			image_generation_status: "none",
		});
		items.push({
			id: social.id,
			channel,
			role: "social nurture",
			title: social.title,
			status: social.status,
			scheduled_at: social.scheduled_at,
			href: itemHref(channel, social.id),
		});
	}

	return {
		summary: `Saved abandoned lead follow-up sequence with ${items.length} review items: 3 emails and 3 social reminders.`,
		items,
	};
}

export function getAutomationRecipes(): AutomationRecipe[] {
	return recipes;
}

export function getAutomationRecipe(id: string): AutomationRecipe | null {
	return recipes.find((recipe) => recipe.id === id) || null;
}

export function getAutomationRecipeRuns(limit = 20): AutomationRecipeRun[] {
	const rows = openAutomationDb()
		.prepare("SELECT * FROM automation_recipe_runs ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as AutomationRecipeRunRow[];
	return rows.map(runFromRow);
}

export function runAutomationRecipe(input: AutomationRecipeInput): AutomationRecipeResult {
	const recipe = getAutomationRecipe(oneLine(input.recipe_id, 80));
	if (!recipe) throw new Error("Choose a valid automation recipe.");
	const start = parseDate(input.start_date, addDays(new Date(), 1));
	const end = addDays(start, recipe.duration_days);
	const status = normalizeStatus(input.status);
	const topic = oneLine(input.topic, 180) || recipe.default_topic;
	const audit = requestAudit({ recipe, persona_id: input.persona_id, topic, start, status });
	const duplicate = boolFlag(input.allow_duplicate) ? null : recentDuplicateRun(audit.signature);
	if (duplicate) {
		throw new Error(`This exact recipe was already saved at ${duplicate.created_at}. Use Run Again With Same Settings to intentionally create another copy.`);
	}
	let items: AutomationGeneratedItem[] = [];
	let summary = "";
	let result: unknown = {};

	if (recipe.kind === "campaign") {
		const campaignResult = generateCampaignPackage({
			goal: recipe.default_goal,
			offer: getBusinessProfile().offer_summary,
			persona_id: input.persona_id,
			topic,
			channels: recipe.channels as CampaignChannel[],
			start_date: dateValue(start),
			end_date: dateValue(end),
			cta: recipe.default_cta,
			status,
		} satisfies CampaignBuilderInput);
		items = campaignItems(campaignResult);
		summary = `${recipe.title}: ${campaignResult.summary}`;
		result = {
			...campaignResult,
			automation_request: audit,
		};
	} else {
		const followUp = generateFollowUpSequence(recipe, { ...input, topic, start_date: dateValue(start), status });
		items = followUp.items;
		summary = followUp.summary;
		result = {
			...followUp,
			automation_request: audit,
		};
	}

	const run = saveAutomationRun({ recipe, items, result, summary });
	return {
		ok: true,
		recipe,
		run,
		summary,
		items,
		next_links: [
			{ label: "Review Calendar", href: "/content-calendar/" },
			{ label: "Approved Queue", href: "/approved-content-calendar/" },
			{ label: "Newsletter Builder", href: "/newsletter-builder/" },
		],
	};
}
