import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { getBlogDraft, getBlogDrafts, saveBlogDraft, type BlogDraft } from "./blog-db";
import { saveNewsletterDraft, type NewsletterDraft } from "./newsletter-db";
import { saveSocialContentItem, type SocialContentChannel, type SocialContentItem } from "./content-item-db";
import { getFreshNewsItems, type NewsItem } from "./news-db";
import { parseSourceReferences, sourceReferenceDataJson, sourceReferenceText } from "./source-reference-utils";

export type RepurposeSourceType = "blog" | "news";
export type RepurposedAssetType =
	| "newsletter"
	| "linkedin_angle"
	| "x_post"
	| "threads_thread"
	| "image_prompt_set"
	| "website_faq_snippet";

export type RepurposingInput = {
	source_type?: unknown;
	source_id?: unknown;
	status?: unknown;
	start_date?: unknown;
};

export type RepurposedAsset = {
	id: string;
	source_type: RepurposeSourceType;
	source_id: string;
	asset_type: RepurposedAssetType;
	channel: string;
	title: string;
	body: string;
	generated_item_id: string;
	source_title: string;
	source_url: string;
	created_at: string;
	updated_at: string;
};

export type RepurposingRun = {
	id: string;
	source_type: RepurposeSourceType;
	source_id: string;
	source_title: string;
	source_url: string;
	item_ids_json: string;
	asset_ids_json: string;
	counts_json: string;
	summary: string;
	created_at: string;
	updated_at: string;
};

export type RepurposingSourceOption = {
	id: string;
	type: RepurposeSourceType;
	title: string;
	label: string;
	meta: string;
};

export type RepurposingResultItem = {
	id: string;
	asset_id: string;
	asset_type: RepurposedAssetType;
	channel: string;
	title: string;
	preview: string;
	status: string;
	scheduled_at: string;
	href: string;
};

export type RepurposingResult = {
	ok: true;
	package_id: string;
	source: {
		type: RepurposeSourceType;
		id: string;
		title: string;
		url: string;
	};
	summary: string;
	items: RepurposingResultItem[];
	image_prompts: string[];
	faq_snippet: {
		asset_id: string;
		blog_id: string;
		title: string;
		body: string;
	};
};

type RepurposedAssetRow = RepurposedAsset;
type RepurposingRunRow = RepurposingRun;

type SourceContent = {
	type: RepurposeSourceType;
	id: string;
	title: string;
	body: string;
	excerpt: string;
	url: string;
	source: string;
	published_at: string;
	source_references: string;
	source_reference_data: string;
};

let db: DatabaseSync | null = null;
function openRepurposingDb(): DatabaseSync {
	if (db) return db;
	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS repurposed_assets (
			id TEXT PRIMARY KEY,
			source_type TEXT NOT NULL DEFAULT 'blog',
			source_id TEXT NOT NULL DEFAULT '',
			asset_type TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT '',
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			generated_item_id TEXT NOT NULL DEFAULT '',
			source_title TEXT NOT NULL DEFAULT '',
			source_url TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS repurposed_assets_source_idx
			ON repurposed_assets (source_type, source_id, created_at DESC);

		CREATE INDEX IF NOT EXISTS repurposed_assets_type_idx
			ON repurposed_assets (asset_type, created_at DESC);

		CREATE TABLE IF NOT EXISTS repurposing_runs (
			id TEXT PRIMARY KEY,
			source_type TEXT NOT NULL DEFAULT 'blog',
			source_id TEXT NOT NULL DEFAULT '',
			source_title TEXT NOT NULL DEFAULT '',
			source_url TEXT NOT NULL DEFAULT '',
			item_ids_json TEXT NOT NULL DEFAULT '[]',
			asset_ids_json TEXT NOT NULL DEFAULT '[]',
			counts_json TEXT NOT NULL DEFAULT '{}',
			summary TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS repurposing_runs_source_idx
			ON repurposing_runs (source_type, source_id, created_at DESC);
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

function normalizeSourceType(value: unknown): RepurposeSourceType {
	return String(value || "").trim().toLowerCase() === "news" ? "news" : "blog";
}

function normalizeStatus(value: unknown): "draft" | "review" {
	return String(value || "").trim() === "draft" ? "draft" : "review";
}

function normalizeAssetType(value: unknown): RepurposedAssetType {
	const type = String(value || "").trim();
	return ["newsletter", "linkedin_angle", "x_post", "threads_thread", "image_prompt_set", "website_faq_snippet"].includes(type)
		? (type as RepurposedAssetType)
		: "newsletter";
}

function dateValue(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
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

function dateTimeValue(date: Date, hour: number, minute = 0): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${dateValue(date)} ${pad(hour)}:${pad(minute)}:00`;
}

function stripHtml(value: string): string {
	return value
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, "\"")
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function shortText(value: string, maxWords: number): string {
	const words = stripHtml(value).split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function sentenceSeeds(source: SourceContent): string[] {
	const text = stripHtml(`${source.excerpt}\n${source.body}`);
	const sentences = text
		.split(/(?<=[.!?])\s+/)
		.map((item) => oneLine(item, 260))
		.filter((item) => item.length > 40)
		.slice(0, 12);
	return sentences.length ? sentences : [source.excerpt || source.title];
}

function slug(value: string): string {
	return value
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 120);
}

function assetFromRow(row: RepurposedAssetRow): RepurposedAsset {
	return {
		...row,
		source_type: normalizeSourceType(row.source_type),
		asset_type: normalizeAssetType(row.asset_type),
	};
}

function runFromRow(row: RepurposingRunRow): RepurposingRun {
	return {
		...row,
		source_type: normalizeSourceType(row.source_type),
	};
}

function saveRepurposedAsset(input: {
	source: SourceContent;
	asset_type: RepurposedAssetType;
	channel: string;
	title: string;
	body: string;
	generated_item_id?: string;
}): RepurposedAsset {
	const id = randomUUID();
	openRepurposingDb().prepare(`
		INSERT INTO repurposed_assets (
			id, source_type, source_id, asset_type, channel, title, body, generated_item_id,
			source_title, source_url, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		id,
		input.source.type,
		input.source.id,
		input.asset_type,
		input.channel,
		oneLine(input.title, 180),
		cleanText(input.body, 60000),
		oneLine(input.generated_item_id, 80),
		oneLine(input.source.title, 240),
		oneLine(input.source.url, 1000),
	);
	const row = openRepurposingDb().prepare("SELECT * FROM repurposed_assets WHERE id = ?").get(id) as RepurposedAssetRow | undefined;
	if (!row) throw new Error("Repurposed asset could not be saved.");
	return assetFromRow(row);
}

function saveRepurposingRun(input: {
	source: SourceContent;
	items: RepurposingResultItem[];
	assets: RepurposedAsset[];
	summary: string;
}): RepurposingRun {
	const id = randomUUID();
	const counts = input.assets.reduce<Record<string, number>>((totals, asset) => {
		totals[asset.asset_type] = (totals[asset.asset_type] || 0) + 1;
		return totals;
	}, {});
	openRepurposingDb().prepare(`
		INSERT INTO repurposing_runs (
			id, source_type, source_id, source_title, source_url, item_ids_json, asset_ids_json,
			counts_json, summary, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		id,
		input.source.type,
		input.source.id,
		input.source.title,
		input.source.url,
		JSON.stringify(input.items.map((item) => item.id)),
		JSON.stringify(input.assets.map((asset) => asset.id)),
		JSON.stringify(counts),
		input.summary,
	);
	const row = openRepurposingDb().prepare("SELECT * FROM repurposing_runs WHERE id = ?").get(id) as RepurposingRunRow | undefined;
	if (!row) throw new Error("Repurposing package could not be saved.");
	return runFromRow(row);
}

export function getRepurposedAssets(limit = 100): RepurposedAsset[] {
	const rows = openRepurposingDb()
		.prepare("SELECT * FROM repurposed_assets ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(500, limit))) as RepurposedAssetRow[];
	return rows.map(assetFromRow);
}

export function getRepurposingRuns(limit = 30): RepurposingRun[] {
	const rows = openRepurposingDb()
		.prepare("SELECT * FROM repurposing_runs ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(200, limit))) as RepurposingRunRow[];
	return rows.map(runFromRow);
}

function newsById(id: string): NewsItem | null {
	return getFreshNewsItems(100).find((item) => item.id === id) || null;
}

function sourceReferencesForNews(item: NewsItem): { text: string; data: string } {
	if (/^https?:\/\//i.test(item.url)) {
		const records = parseSourceReferences([{
			source_title: item.title,
			source_url: item.url,
			source_type: "Article",
			source_date: item.published_at.slice(0, 10),
			used_for: "repurposed content source",
		}]);
		return {
			text: sourceReferenceText(records),
			data: sourceReferenceDataJson(records),
		};
	}
	return {
		text: `${item.source || "News item"} | Internal news signal | Used for repurposed content source`,
		data: sourceReferenceDataJson([]),
	};
}

function loadSource(type: RepurposeSourceType, id: string): SourceContent {
	if (type === "news") {
		const item = newsById(id);
		if (!item) throw new Error("News item not found.");
		const refs = sourceReferencesForNews(item);
		return {
			type,
			id: item.id,
			title: item.title,
			body: item.summary,
			excerpt: item.angle || item.summary,
			url: item.url,
			source: item.source,
			published_at: item.published_at,
			source_references: refs.text,
			source_reference_data: refs.data,
		};
	}
	const draft = getBlogDraft(id);
	if (!draft) throw new Error("Blog draft not found.");
	return {
		type,
		id: draft.id,
		title: draft.title,
		body: draft.body,
		excerpt: draft.excerpt || stripHtml(draft.body).slice(0, 300),
		url: draft.published_url,
		source: "blog draft",
		published_at: draft.published_at || draft.updated_at,
		source_references: draft.source_references || `${draft.title} | Internal blog draft | Used for repurposed content source`,
		source_reference_data: draft.source_reference_data || sourceReferenceDataJson([]),
	};
}

export function getRepurposingSourceOptions(): RepurposingSourceOption[] {
	const blogs = getBlogDrafts(60).map((item) => ({
		id: item.id,
		type: "blog" as const,
		title: item.title,
		label: `Blog - ${item.title}`,
		meta: `${item.status}${item.published_url ? " - published" : ""}`,
	}));
	const news = getFreshNewsItems(60).map((item) => ({
		id: item.id,
		type: "news" as const,
		title: item.title,
		label: `News - ${item.title}`,
		meta: `${item.source} - ${item.published_at || "date unknown"}`,
	}));
	return [...blogs, ...news];
}

function newsletterHtml(source: SourceContent, cta: string): string {
	const seed = sentenceSeeds(source)[0];
	return `<!doctype html><html><body><section>
<p>Repurposed from: ${escapeHtml(source.title)}</p>
<h1>${escapeHtml(source.title)}</h1>
<p>${escapeHtml(seed)}</p>
<h2>Why it matters</h2>
<p>${escapeHtml(source.excerpt || shortText(source.body, 60))}</p>
<h2>What to do next</h2>
<p>Use the original idea as a practical decision prompt: what is slowing the buyer down, what proof would reduce risk, and what next step should be easiest?</p>
<p>${escapeHtml(cta)}</p>
<section><h2>Source</h2><p>${source.url ? `<a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a>` : escapeHtml(source.title)}</p></section>
</section></body></html>`;
}

function linkedinAngles(source: SourceContent): string[] {
	const seeds = sentenceSeeds(source);
	const angles = [
		["Problem angle", "The real issue is not the tool or channel. It is the decision friction underneath it."],
		["Proof angle", "Before asking someone to act, show the evidence that makes the next step feel sensible."],
		["Operations angle", "Marketing works better when the operational handoff behind it is clear."],
		["Buyer angle", "A good post helps the right buyer recognize their own problem without feeling pushed."],
		["Contrarian angle", "More content is not the same thing as more momentum."],
	];
	return angles.map(([label, hook], index) => [
		`${label}: ${source.title}`,
		"",
		hook,
		"",
		seeds[index % seeds.length],
		"",
		"Useful next step: turn this into one concrete check, one example, and one low-friction CTA.",
	].join("\n"));
}

function xPosts(source: SourceContent): string[] {
	const seeds = sentenceSeeds(source);
	return Array.from({ length: 5 }, (_, index) => {
		const seed = seeds[index % seeds.length];
		return shortText(`${source.title}: ${seed} The useful move is to make one next decision clearer.`, 38);
	});
}

function threadsThread(source: SourceContent): string {
	const seeds = sentenceSeeds(source);
	return [
		`1/ ${source.title}`,
		`2/ The useful question: what should someone understand differently after reading this?`,
		`3/ ${seeds[0] || source.excerpt}`,
		`4/ ${seeds[1] || "Turn the idea into a practical check, not a vague opinion."}`,
		`5/ The CTA should be small: inspect one workflow, review one proof point, or ask one better question.`,
		`6/ Source: ${source.url || source.source || source.title}`,
	].join("\n\n");
}

function imagePromptSet(source: SourceContent): string[] {
	const profile = getBusinessProfile();
	const business = oneLine(profile.business_name, 120) || "BDLP";
	return [
		`Editorial cover image for ${business}, based on "${source.title}". Show a realistic business team reviewing a practical digital workflow, natural light, clean desk, no readable text, no logos.`,
		`LinkedIn square image for "${source.title}". Show a decision-maker comparing signals on a simple dashboard-like workspace, human focus, restrained brand colors, no fake UI text.`,
		`Newsletter header for "${source.title}". Show a calm operational planning moment with laptop, notes, and clear visual hierarchy, no readable words.`,
		`Website FAQ/snippet image for "${source.title}". Show a close-up of organized implementation notes and checklist marks, practical and credible, no readable text.`,
	];
}

function faqSnippetHtml(source: SourceContent): string {
	const plain = stripHtml(`${source.excerpt} ${source.body}`);
	return `<!doctype html><html><body><section>
<h1>FAQ snippet: ${escapeHtml(source.title)}</h1>
<h2>What is the main idea?</h2>
<p>${escapeHtml(shortText(plain, 55))}</p>
<h2>Why should a buyer care?</h2>
<p>Because the topic points to a practical decision: what to fix, what to prove, and what action should come next.</p>
<h2>How can this be used on the website?</h2>
<p>Use this as a compact FAQ block below a related service, blog, or lead magnet page. Keep the CTA close to the answer.</p>
<h2>Suggested snippet</h2>
<p>${escapeHtml(shortText(`${source.title}: ${source.excerpt || plain}`, 42))}</p>
</section></body></html>`;
}

function itemHref(channel: string, id: string): string {
	return channel === "newsletter" ? `/newsletter-builder/?draft=${encodeURIComponent(id)}` : `/content-calendar/?item=${encodeURIComponent(id)}`;
}

export function generateRepurposedContent(input: RepurposingInput): RepurposingResult {
	const sourceType = normalizeSourceType(input.source_type);
	const sourceId = oneLine(input.source_id, 80);
	if (!sourceId) throw new Error("Choose a blog or news item to repurpose.");
	const source = loadSource(sourceType, sourceId);
	const status = normalizeStatus(input.status);
	const start = parseDate(input.start_date, addDays(new Date(), 1));
	const campaign = `Repurpose - ${source.title}`.slice(0, 180);
	const cta = "Use this idea to start a better-fit conversation.";
	const items: RepurposingResultItem[] = [];
	const assets: RepurposedAsset[] = [];

	const newsletterTitle = `Newsletter: ${source.title}`.slice(0, 180);
	const newsletterBody = newsletterHtml(source, cta);
	const newsletter: NewsletterDraft = saveNewsletterDraft({
		title: newsletterTitle,
		body: newsletterBody,
		status,
		scheduled_at: dateTimeValue(start, 10),
		campaign,
		ai_model: "astro:repurposing-engine",
		source_references: source.source_references,
		source_reference_data: source.source_reference_data,
		image_prompt: imagePromptSet(source)[2],
		image_generation_status: "none",
	});
	const newsletterAsset = saveRepurposedAsset({
		source,
		asset_type: "newsletter",
		channel: "newsletter",
		title: newsletter.title,
		body: newsletter.body,
		generated_item_id: newsletter.id,
	});
	assets.push(newsletterAsset);
	items.push({
		id: newsletter.id,
		asset_id: newsletterAsset.id,
		asset_type: "newsletter",
		channel: "newsletter",
		title: newsletter.title,
		preview: shortText(newsletter.body, 34),
		status: newsletter.status,
		scheduled_at: newsletter.scheduled_at,
		href: itemHref("newsletter", newsletter.id),
	});

	linkedinAngles(source).forEach((body, index) => {
		const social: SocialContentItem = saveSocialContentItem({
			title: `LinkedIn angle ${index + 1}: ${source.title}`,
			body,
			channel: "linkedin",
			status,
			scheduled_at: dateTimeValue(addDays(start, index), 11),
			campaign,
			ai_model: "astro:repurposing-engine",
			source_references: source.source_references,
			source_reference_data: source.source_reference_data,
			image_prompt: imagePromptSet(source)[1],
			image_generation_status: "none",
		});
		const asset = saveRepurposedAsset({
			source,
			asset_type: "linkedin_angle",
			channel: "linkedin",
			title: social.title,
			body: social.body,
			generated_item_id: social.id,
		});
		assets.push(asset);
		items.push({
			id: social.id,
			asset_id: asset.id,
			asset_type: "linkedin_angle",
			channel: "linkedin",
			title: social.title,
			preview: shortText(social.body, 38),
			status: social.status,
			scheduled_at: social.scheduled_at,
			href: itemHref("linkedin", social.id),
		});
	});

	xPosts(source).forEach((body, index) => {
		const social: SocialContentItem = saveSocialContentItem({
			title: `X post ${index + 1}: ${source.title}`,
			body,
			channel: "x",
			status,
			scheduled_at: dateTimeValue(addDays(start, index), 14, 30),
			campaign,
			ai_model: "astro:repurposing-engine",
			source_references: source.source_references,
			source_reference_data: source.source_reference_data,
			image_prompt: imagePromptSet(source)[1],
			image_generation_status: "none",
		});
		const asset = saveRepurposedAsset({
			source,
			asset_type: "x_post",
			channel: "x",
			title: social.title,
			body: social.body,
			generated_item_id: social.id,
		});
		assets.push(asset);
		items.push({
			id: social.id,
			asset_id: asset.id,
			asset_type: "x_post",
			channel: "x",
			title: social.title,
			preview: shortText(social.body, 38),
			status: social.status,
			scheduled_at: social.scheduled_at,
			href: itemHref("x", social.id),
		});
	});

	const threadBody = threadsThread(source);
	const thread: SocialContentItem = saveSocialContentItem({
		title: `Threads thread: ${source.title}`,
		body: threadBody,
		channel: "threads",
		status,
		scheduled_at: dateTimeValue(addDays(start, 1), 15),
		campaign,
		ai_model: "astro:repurposing-engine",
		source_references: source.source_references,
		source_reference_data: source.source_reference_data,
		image_prompt: imagePromptSet(source)[1],
		image_generation_status: "none",
	});
	const threadAsset = saveRepurposedAsset({
		source,
		asset_type: "threads_thread",
		channel: "threads",
		title: thread.title,
		body: thread.body,
		generated_item_id: thread.id,
	});
	assets.push(threadAsset);
	items.push({
		id: thread.id,
		asset_id: threadAsset.id,
		asset_type: "threads_thread",
		channel: "threads",
		title: thread.title,
		preview: shortText(thread.body, 42),
		status: thread.status,
		scheduled_at: thread.scheduled_at,
		href: itemHref("threads", thread.id),
	});

	const prompts = imagePromptSet(source);
	const promptAsset = saveRepurposedAsset({
		source,
		asset_type: "image_prompt_set",
		channel: "image",
		title: `Image prompt set: ${source.title}`,
		body: prompts.map((prompt, index) => `${index + 1}. ${prompt}`).join("\n\n"),
	});
	assets.push(promptAsset);

	const faqBody = faqSnippetHtml(source);
	const faqTitle = `FAQ/snippet: ${source.title}`.slice(0, 180);
	const faqBlog: BlogDraft = saveBlogDraft({
		title: faqTitle,
		body: faqBody,
		status,
		scheduled_at: dateTimeValue(addDays(start, 2), 9),
		campaign,
		ai_model: "astro:repurposing-engine",
		source_references: source.source_references,
		source_reference_data: source.source_reference_data,
		image_prompt: prompts[3],
		seo_title: faqTitle,
		meta_description: `FAQ and website snippet repurposed from ${source.title}.`,
		slug: slug(faqTitle),
		natural_keywords: [source.title, "FAQ", "snippet"].join(", "),
		excerpt: shortText(stripHtml(faqBody), 45),
		image_generation_status: "none",
	});
	const faqAsset = saveRepurposedAsset({
		source,
		asset_type: "website_faq_snippet",
		channel: "website",
		title: faqBlog.title,
		body: faqBlog.body,
		generated_item_id: faqBlog.id,
	});
	assets.push(faqAsset);
	items.push({
		id: faqBlog.id,
		asset_id: faqAsset.id,
		asset_type: "website_faq_snippet",
		channel: "blog",
		title: faqBlog.title,
		preview: shortText(faqBlog.body, 38),
		status: faqBlog.status,
		scheduled_at: faqBlog.scheduled_at,
		href: itemHref("blog", faqBlog.id),
	});

	const summary = `Repurposed "${source.title}" into ${items.length} saved review items plus an image prompt set.`;
	const run = saveRepurposingRun({ source, items, assets, summary });

	return {
		ok: true,
		package_id: run.id,
		source: {
			type: source.type,
			id: source.id,
			title: source.title,
			url: source.url,
		},
		summary,
		items,
		image_prompts: prompts,
		faq_snippet: {
			asset_id: faqAsset.id,
			blog_id: faqBlog.id,
			title: faqBlog.title,
			body: faqBlog.body,
		},
	};
}
