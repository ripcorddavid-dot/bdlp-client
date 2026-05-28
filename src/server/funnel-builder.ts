import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { textToPoints } from "../data/bdlp";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { saveBlogDraft, type BlogDraft } from "./blog-db";
import { saveSocialContentItem, type SocialContentChannel, type SocialContentItem } from "./content-item-db";
import { getCalendarItems, type ContentChannel } from "./content-calendar-db";
import { saveNewsletterDraft, type NewsletterDraft } from "./newsletter-db";
import { getPersonas, type Persona } from "./persona-db";
import { getLatestResearchJob } from "./research-db";
import { scoreContentQuality } from "./human-voice-score";
import { sourceReferenceDataJson } from "./source-reference-utils";

export type LeadFunnelInput = {
	landing_page_idea?: unknown;
	lead_magnet_title?: unknown;
	email_signup_cta?: unknown;
	persona_id?: unknown;
	offer?: unknown;
	topic?: unknown;
	start_date?: unknown;
	status?: unknown;
};

export type LeadFunnel = {
	id: string;
	title: string;
	landing_page_idea: string;
	lead_magnet_title: string;
	email_signup_cta: string;
	persona_id: string;
	persona_label: string;
	offer: string;
	topic: string;
	status: "draft" | "active" | "paused";
	item_ids_json: string;
	summary: string;
	created_at: string;
	updated_at: string;
};

export type FunnelAnalyticsInput = {
	id?: unknown;
	funnel_id?: unknown;
	content_item_id?: unknown;
	channel?: unknown;
	source_url?: unknown;
	source_label?: unknown;
	views?: unknown;
	clicks?: unknown;
	email_opens?: unknown;
	replies?: unknown;
	conversions?: unknown;
	notes?: unknown;
	recorded_at?: unknown;
};

export type FunnelAnalyticsRecord = {
	id: string;
	funnel_id: string;
	content_item_id: string;
	channel: ContentChannel | "landing_page" | "lead_magnet" | "unknown";
	source_url: string;
	source_label: string;
	views: number;
	clicks: number;
	email_opens: number;
	replies: number;
	conversions: number;
	notes: string;
	recorded_at: string;
	created_at: string;
	updated_at: string;
};

export type LeadFunnelPackageItem = {
	id: string;
	channel: ContentChannel | "landing_page";
	role: string;
	title: string;
	status: string;
	scheduled_at: string;
	image_prompt: string;
};

export type LeadFunnelPackage = {
	ok: true;
	funnel: LeadFunnel;
	items: LeadFunnelPackageItem[];
	summary: string;
	recommendation: AnalyticsRecommendation;
};

export type AnalyticsRecommendation = {
	headline: string;
	reason: string;
	next_action: string;
	suggested_topic: string;
	suggested_channels: string[];
	totals: {
		views: number;
		clicks: number;
		email_opens: number;
		replies: number;
		conversions: number;
		conversion_rate: number;
	};
	best_channel: string;
	best_source_url: string;
	best_performing_channel: string;
	next_thing_to_create: string;
	underperforming_cta: string;
	content_to_repurpose_next: string;
	content_to_repurpose_next_url: string;
	content_to_repurpose_next_id: string;
};

type LeadFunnelRow = LeadFunnel;
type FunnelAnalyticsRow = Omit<FunnelAnalyticsRecord, "channel"> & { channel: string };

let db: DatabaseSync | null = null;
const socialChannels: SocialContentChannel[] = ["linkedin", "x", "threads"];

function openFunnelDb(): DatabaseSync {
	if (db) return db;
	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS lead_funnels (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			landing_page_idea TEXT NOT NULL DEFAULT '',
			lead_magnet_title TEXT NOT NULL DEFAULT '',
			email_signup_cta TEXT NOT NULL DEFAULT '',
			persona_id TEXT NOT NULL DEFAULT '',
			persona_label TEXT NOT NULL DEFAULT '',
			offer TEXT NOT NULL DEFAULT '',
			topic TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'draft',
			item_ids_json TEXT NOT NULL DEFAULT '{}',
			summary TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS lead_funnels_updated_at_idx
			ON lead_funnels (updated_at DESC);

		CREATE TABLE IF NOT EXISTS funnel_analytics (
			id TEXT PRIMARY KEY,
			funnel_id TEXT NOT NULL DEFAULT '',
			content_item_id TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT 'unknown',
			source_url TEXT NOT NULL DEFAULT '',
			source_label TEXT NOT NULL DEFAULT '',
			views INTEGER NOT NULL DEFAULT 0,
			clicks INTEGER NOT NULL DEFAULT 0,
			email_opens INTEGER NOT NULL DEFAULT 0,
			replies INTEGER NOT NULL DEFAULT 0,
			conversions INTEGER NOT NULL DEFAULT 0,
			notes TEXT NOT NULL DEFAULT '',
			recorded_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS funnel_analytics_funnel_idx
			ON funnel_analytics (funnel_id, recorded_at DESC);

		CREATE INDEX IF NOT EXISTS funnel_analytics_channel_idx
			ON funnel_analytics (channel, recorded_at DESC);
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

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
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

function addDays(value: Date, days: number): Date {
	const date = new Date(value);
	date.setDate(date.getDate() + days);
	return date;
}

function firstPoint(value: string, fallback: string): string {
	return textToPoints(value)[0] || fallback;
}

function selectedPersona(personaId: string): Persona | null {
	const personas = getPersonas();
	return personas.find((persona) => persona.id === personaId) || personas[0] || null;
}

function normalizeStatus(value: unknown): "draft" | "review" {
	return String(value || "").trim() === "draft" ? "draft" : "review";
}

function normalizeFunnelStatus(value: unknown): LeadFunnel["status"] {
	const status = String(value || "").trim();
	return ["draft", "active", "paused"].includes(status) ? (status as LeadFunnel["status"]) : "draft";
}

function intMetric(value: unknown): number {
	const numeric = Number(value);
	return Number.isFinite(numeric) && numeric > 0 ? Math.round(numeric) : 0;
}

function safeUrl(value: unknown): string {
	const raw = oneLine(value, 1000);
	if (!raw) return "";
	try {
		const url = new URL(raw);
		return /^https?:$/i.test(url.protocol) ? url.toString() : "";
	} catch {
		return "";
	}
}

function normalizeChannel(value: unknown): FunnelAnalyticsRecord["channel"] {
	const channel = String(value || "").trim().toLowerCase().replace(/\s+/g, "_");
	if (["x", "linkedin", "threads", "newsletter", "blog", "landing_page", "lead_magnet"].includes(channel)) {
		return channel as FunnelAnalyticsRecord["channel"];
	}
	return "unknown";
}

function funnelFromRow(row: LeadFunnelRow): LeadFunnel {
	return {
		...row,
		status: normalizeFunnelStatus(row.status),
	};
}

function analyticsFromRow(row: FunnelAnalyticsRow): FunnelAnalyticsRecord {
	return {
		...row,
		channel: normalizeChannel(row.channel),
		views: intMetric(row.views),
		clicks: intMetric(row.clicks),
		email_opens: intMetric(row.email_opens),
		replies: intMetric(row.replies),
		conversions: intMetric(row.conversions),
	};
}

function campaignSlug(value: string): string {
	return value
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 120);
}

function sourceBundle(topic: string): { text: string; data: string; html: string } {
	const internalLines = [
		`Business Context | Internal workspace source | Used for ${topic} offer, voice, proof, and CTA`,
		`Persona Builder | Internal workspace source | Used for ${topic} audience pain points and objections`,
		"Research Brief | Internal workspace source | Used for funnel framing and review notes",
	];
	return {
		text: internalLines.join("\n"),
		data: sourceReferenceDataJson([]),
		html: "<p>Internal workspace sources: Business Context, Persona Builder, and latest research brief.</p>",
	};
}

function imagePrompt(input: { business: string; title: string; audience: string; role: string }): string {
	return [
		`Editorial marketing image for ${input.business}.`,
		`Funnel asset: ${input.role}.`,
		`Title: ${input.title}.`,
		`Audience: ${input.audience}.`,
		"Show a real business decision moment, useful digital system, human focus, clean modern workspace, natural light, restrained brand styling, no readable text, no fake logos.",
	].join(" ");
}

function landingPageHtml(input: {
	title: string;
	business: string;
	landingIdea: string;
	leadMagnet: string;
	cta: string;
	offer: string;
	audience: string;
	pain: string;
	proof: string;
	sourceHtml: string;
}): string {
	return `<!doctype html><html><body><article>
<h1>${escapeHtml(input.title)}</h1>
<p>${escapeHtml(input.landingIdea)}</p>
<h2>For</h2>
<p>${escapeHtml(input.audience)} who are dealing with: ${escapeHtml(input.pain)}</p>
<h2>Lead magnet</h2>
<p><strong>${escapeHtml(input.leadMagnet)}</strong></p>
<h2>Why it is worth requesting</h2>
<p>${escapeHtml(input.offer)}</p>
<h2>Trust angle</h2>
<p>${escapeHtml(input.proof)}</p>
<h2>Signup CTA</h2>
<p>${escapeHtml(input.cta)}</p>
<section><h2>Sources</h2>${input.sourceHtml}</section>
</article></body></html>`;
}

function emailHtml(input: {
	title: string;
	business: string;
	leadMagnet: string;
	cta: string;
	offer: string;
	audience: string;
	pain: string;
	stage: "welcome" | "follow_up";
	sourceHtml: string;
}): string {
	const body = input.stage === "welcome"
		? `<p>Here is the promised ${escapeHtml(input.leadMagnet)}. The useful first move is to compare it with the friction you already see: ${escapeHtml(input.pain)}</p><p>${escapeHtml(input.offer)}</p>`
		: `<p>A quick follow-up on ${escapeHtml(input.leadMagnet)}: if one section felt uncomfortably familiar, that is probably the best place to start.</p><p>The next useful step is simple: ${escapeHtml(input.cta)}</p>`;
	return `<!doctype html><html><body><section>
<p>${escapeHtml(input.business)}</p>
<h1>${escapeHtml(input.title)}</h1>
<p>For ${escapeHtml(input.audience)}</p>
${body}
<p>${escapeHtml(input.cta)}</p>
<section><h2>Review sources</h2>${input.sourceHtml}</section>
</section></body></html>`;
}

function promoPost(input: {
	channel: SocialContentChannel;
	leadMagnet: string;
	topic: string;
	cta: string;
	audience: string;
	pain: string;
}): string {
	if (input.channel === "x") {
		return `${input.leadMagnet}\n\nBuilt for ${input.audience} dealing with ${input.pain}\n\nCTA: ${input.cta}`;
	}
	if (input.channel === "threads") {
		return `Lead magnet idea: ${input.leadMagnet}\n\nThe problem it should help with: ${input.pain}\n\nIf ${input.topic} feels too broad, this turns it into one practical next step.\n\n${input.cta}`;
	}
	return [
		`New lead magnet concept: ${input.leadMagnet}`,
		`This is for ${input.audience} who can feel the cost of ${input.pain}, but need a practical way to decide what to fix first.`,
		`The goal is not to collect random subscribers. It is to start better-fit conversations around ${input.topic}.`,
		`CTA: ${input.cta}`,
	].join("\n\n");
}

function saveFunnel(input: Omit<LeadFunnel, "created_at" | "updated_at">): LeadFunnel {
	openFunnelDb().prepare(`
		INSERT INTO lead_funnels (
			id, title, landing_page_idea, lead_magnet_title, email_signup_cta, persona_id, persona_label,
			offer, topic, status, item_ids_json, summary, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		input.id,
		input.title,
		input.landing_page_idea,
		input.lead_magnet_title,
		input.email_signup_cta,
		input.persona_id,
		input.persona_label,
		input.offer,
		input.topic,
		input.status,
		input.item_ids_json,
		input.summary,
	);
	const saved = getLeadFunnel(input.id);
	if (!saved) throw new Error("Lead funnel could not be saved.");
	return saved;
}

export function getLeadFunnels(limit = 20): LeadFunnel[] {
	const rows = openFunnelDb()
		.prepare("SELECT * FROM lead_funnels ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as LeadFunnelRow[];
	return rows.map(funnelFromRow);
}

export function getLeadFunnel(id: string): LeadFunnel | null {
	const row = openFunnelDb().prepare("SELECT * FROM lead_funnels WHERE id = ?").get(oneLine(id, 80)) as LeadFunnelRow | undefined;
	return row ? funnelFromRow(row) : null;
}

export function getFunnelAnalytics(limit = 100): FunnelAnalyticsRecord[] {
	const rows = openFunnelDb()
		.prepare("SELECT * FROM funnel_analytics ORDER BY datetime(recorded_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(500, limit))) as FunnelAnalyticsRow[];
	return rows.map(analyticsFromRow);
}

export function saveFunnelAnalytics(input: FunnelAnalyticsInput): FunnelAnalyticsRecord {
	const id = oneLine(input.id, 80) || randomUUID();
	const recordedAt = /^\d{4}-\d{2}-\d{2}$/.test(String(input.recorded_at || ""))
		? `${String(input.recorded_at)} 12:00:00`
		: nowSql();
	openFunnelDb().prepare(`
		INSERT INTO funnel_analytics (
			id, funnel_id, content_item_id, channel, source_url, source_label,
			views, clicks, email_opens, replies, conversions, notes, recorded_at, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			funnel_id = excluded.funnel_id,
			content_item_id = excluded.content_item_id,
			channel = excluded.channel,
			source_url = excluded.source_url,
			source_label = excluded.source_label,
			views = excluded.views,
			clicks = excluded.clicks,
			email_opens = excluded.email_opens,
			replies = excluded.replies,
			conversions = excluded.conversions,
			notes = excluded.notes,
			recorded_at = excluded.recorded_at,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		id,
		oneLine(input.funnel_id, 80),
		oneLine(input.content_item_id, 80),
		normalizeChannel(input.channel),
		safeUrl(input.source_url),
		oneLine(input.source_label, 220),
		intMetric(input.views),
		intMetric(input.clicks),
		intMetric(input.email_opens),
		intMetric(input.replies),
		intMetric(input.conversions),
		cleanText(input.notes, 1000),
		recordedAt,
	);
	const row = openFunnelDb().prepare("SELECT * FROM funnel_analytics WHERE id = ?").get(id) as FunnelAnalyticsRow | undefined;
	if (!row) throw new Error("Analytics record could not be saved.");
	return analyticsFromRow(row);
}

export function getAnalyticsRecommendation(): AnalyticsRecommendation {
	const records = getFunnelAnalytics(500);
	const totals = records.reduce(
		(sum, row) => ({
			views: sum.views + row.views,
			clicks: sum.clicks + row.clicks,
			email_opens: sum.email_opens + row.email_opens,
			replies: sum.replies + row.replies,
			conversions: sum.conversions + row.conversions,
		}),
		{ views: 0, clicks: 0, email_opens: 0, replies: 0, conversions: 0 },
	);
	const conversionRate = totals.views > 0 ? Math.round((totals.conversions / totals.views) * 1000) / 10 : 0;
	const byChannel = new Map<string, { score: number; conversions: number; clicks: number; replies: number }>();
	const bySource = new Map<string, { score: number; url: string }>();
	for (const record of records) {
		const score = record.conversions * 8 + record.replies * 4 + record.clicks * 2 + record.email_opens + Math.round(record.views / 100);
		const channel = byChannel.get(record.channel) || { score: 0, conversions: 0, clicks: 0, replies: 0 };
		channel.score += score;
		channel.conversions += record.conversions;
		channel.clicks += record.clicks;
		channel.replies += record.replies;
		byChannel.set(record.channel, channel);
		if (record.source_url) {
			const source = bySource.get(record.source_url) || { score: 0, url: record.source_url };
			source.score += score;
			bySource.set(record.source_url, source);
		}
	}
	const bestChannel = [...byChannel.entries()].sort((a, b) => b[1].score - a[1].score)[0]?.[0] || "";
	const bestSource = [...bySource.values()].sort((a, b) => b.score - a.score)[0]?.url || "";
	const repurposeCandidate = getCalendarItems(160)
		.filter((item) => ["blog", "newsletter"].includes(item.channel))
		.sort((left, right) => {
			const leftMatchesBest = Boolean(bestSource && (left.published_url === bestSource || left.source_references?.includes(bestSource)));
			const rightMatchesBest = Boolean(bestSource && (right.published_url === bestSource || right.source_references?.includes(bestSource)));
			const leftScore = (leftMatchesBest ? 8 : 0) + (left.source_count || 0) + (left.status === "published" ? 4 : left.status === "approved" ? 3 : 1);
			const rightScore = (rightMatchesBest ? 8 : 0) + (right.source_count || 0) + (right.status === "published" ? 4 : right.status === "approved" ? 3 : 1);
			return rightScore - leftScore || right.updated_at.localeCompare(left.updated_at);
		})[0];
	let headline = "Add first analytics records";
	let reason = "BDLP needs views, clicks, opens, replies, conversions, and source URLs before it can learn from real performance.";
	let nextAction = "Record the first result from a published post, newsletter, or landing page.";
	let suggestedTopic = "First lead magnet performance review";
	let suggestedChannels = ["blog", "newsletter"];
	let underperformingCta = "No underperforming CTA detected yet. Add views, clicks, opens, replies, and conversions to expose weak CTAs.";

	if (records.length > 0) {
		if (totals.views > 0 && totals.clicks / Math.max(1, totals.views) < 0.02) {
			headline = "Create a stronger hook and landing-page angle";
			reason = "Views are arriving, but clicks are low. The next content should make the promise and CTA more concrete.";
			nextAction = "Create a new landing-page intro, LinkedIn post, and X post testing a sharper problem statement.";
			suggestedTopic = "Why the current workflow is costing more than it looks";
			suggestedChannels = ["landing_page", "linkedin", "x"];
			underperformingCta = "The current CTA is not earning clicks from views. Test a more concrete promise and a smaller next step.";
		} else if (totals.clicks > 0 && totals.conversions / Math.max(1, totals.clicks) < 0.08) {
			headline = "Add proof and objection-handling content";
			reason = "People are clicking, but they are not converting often enough. The next content should reduce risk and answer the buying objection.";
			nextAction = "Create a proof-led blog post, follow-up email, and Threads post that explain what happens after signup.";
			suggestedTopic = "What happens after you request the lead magnet";
			suggestedChannels = ["blog", "newsletter", "threads"];
			underperformingCta = "The CTA is getting clicks but not enough conversions. Add proof, expectation-setting, and less-risky language near the form or reply ask.";
		} else if (totals.email_opens > totals.clicks * 3 && totals.email_opens > 0) {
			headline = "Test a clearer email CTA";
			reason = "Email opens are stronger than clicks. The next content should reduce choices and make one next action obvious.";
			nextAction = "Create a CTA-focused follow-up email and one social reminder tied to the same promise.";
			suggestedTopic = "One next step after reading the lead magnet";
			suggestedChannels = ["newsletter", "linkedin"];
			underperformingCta = "The email CTA is underperforming after opens. Use one link, one action, and a more specific reason to click.";
		} else {
			headline = bestChannel ? `Double down on ${bestChannel}` : "Double down on the strongest source";
			reason = "The recorded metrics show enough engagement to create a second asset around the best-performing angle.";
			nextAction = "Create a campaign variant that expands the same promise with a new proof point and a direct CTA.";
			suggestedTopic = "A deeper version of the best-performing funnel angle";
			suggestedChannels = bestChannel ? [bestChannel, "newsletter"] : ["blog", "newsletter"];
			underperformingCta = "No severe CTA weakness is visible. Keep the strongest CTA, but test a proof-led variant.";
		}
	}

	return {
		headline,
		reason,
		next_action: nextAction,
		suggested_topic: suggestedTopic,
		suggested_channels: suggestedChannels,
		totals: {
			...totals,
			conversion_rate: conversionRate,
		},
		best_channel: bestChannel,
		best_source_url: bestSource,
		best_performing_channel: bestChannel || "Not enough analytics yet",
		next_thing_to_create: nextAction,
		underperforming_cta: underperformingCta,
		content_to_repurpose_next: repurposeCandidate?.title || (bestSource ? "Repurpose the best-performing source URL" : "Add analytics or approve a blog/newsletter before choosing a repurposing candidate."),
		content_to_repurpose_next_url: bestSource || repurposeCandidate?.published_url || "",
		content_to_repurpose_next_id: repurposeCandidate?.id || "",
	};
}

export function generateLeadFunnelPackage(input: LeadFunnelInput): LeadFunnelPackage {
	const profile = getBusinessProfile();
	const research = getLatestResearchJob();
	const business = oneLine(profile.business_name, 120) || "BDLP";
	const persona = selectedPersona(oneLine(input.persona_id, 80));
	const personaLabel = persona ? `${persona.name}${persona.role ? `, ${persona.role}` : ""}` : firstPoint(profile.target_segments, "best-fit buyer");
	const audience = persona?.role || firstPoint(profile.target_segments, "best-fit buyers");
	const pain = firstPoint(persona?.pain_points || profile.buying_triggers, "the next buying decision feels unclear");
	const proof = firstPoint(profile.proof_assets || profile.case_studies, `${business} has saved proof and case context in the workspace.`);
	const topic = oneLine(input.topic, 180) || "lead generation automation";
	const offer = oneLine(input.offer, 420) || firstPoint(profile.offer_summary, "A practical service offer for better-fit leads");
	const landingIdea = oneLine(input.landing_page_idea, 500) || `A focused landing page that offers a useful ${topic} checklist for ${audience}.`;
	const leadMagnet = oneLine(input.lead_magnet_title, 180) || `${topic}: practical readiness checklist`;
	const cta = oneLine(input.email_signup_cta, 220) || `Get the ${leadMagnet}`;
	const status = normalizeStatus(input.status);
	const start = parseDate(input.start_date, addDays(new Date(), 1));
	const sources = sourceBundle(topic);
	const funnelId = randomUUID();
	const title = `${leadMagnet} funnel`;
	const campaign = `Lead Funnel - ${leadMagnet}`.slice(0, 180);
	const itemIds = {
		landing_page_blog_id: "",
		welcome_email_id: "",
		follow_up_email_id: "",
		promo_blog_id: "",
		social_item_ids: [] as string[],
	};
	const items: LeadFunnelPackageItem[] = [];
	const sourceResearchId = research?.id || "";

	const landingTitle = `Landing page brief: ${leadMagnet}`;
	const landingBody = landingPageHtml({
		title: landingTitle,
		business,
		landingIdea,
		leadMagnet,
		cta,
		offer,
		audience,
		pain,
		proof,
		sourceHtml: sources.html,
	});
	const landingQuality = scoreContentQuality({ title: landingTitle, body: landingBody, channel: "blog" });
	const landing: BlogDraft = saveBlogDraft({
		title: landingTitle,
		body: landingBody,
		status,
		scheduled_at: dateTimeValue(start, 9),
		persona_id: persona?.id || "",
		campaign,
		ai_model: "astro:lead-funnel-builder",
		source_research_job_id: sourceResearchId,
		image_prompt: imagePrompt({ business, title: leadMagnet, audience, role: "lead magnet landing page" }),
		seo_title: landingTitle,
		meta_description: `${leadMagnet} landing page concept for ${audience}.`,
		slug: campaignSlug(leadMagnet),
		natural_keywords: [topic, leadMagnet, business].join(", "),
		excerpt: landingIdea,
		source_references: sources.text,
		source_reference_data: sources.data,
		human_voice_score: landingQuality.human_voice.score,
		human_voice_warnings: landingQuality.human_voice.warnings.join("\n"),
		publish_readiness_score: landingQuality.score,
		approval_warnings: [...landingQuality.blockers, ...landingQuality.warnings].join("\n"),
		image_generation_status: "none",
	});
	itemIds.landing_page_blog_id = landing.id;
	items.push({ id: landing.id, channel: "landing_page", role: "Landing page idea", title: landing.title, status: landing.status, scheduled_at: landing.scheduled_at, image_prompt: landing.image_prompt });

	const welcomeTitle = `Welcome: ${leadMagnet}`;
	const welcome: NewsletterDraft = saveNewsletterDraft({
		title: welcomeTitle,
		body: emailHtml({ title: welcomeTitle, business, leadMagnet, cta, offer, audience, pain, stage: "welcome", sourceHtml: sources.html }),
		status,
		scheduled_at: dateTimeValue(start, 10),
		persona_id: persona?.id || "",
		campaign,
		ai_model: "astro:lead-funnel-builder",
		source_research_job_id: sourceResearchId,
		source_references: sources.text,
		source_reference_data: sources.data,
		image_prompt: imagePrompt({ business, title: leadMagnet, audience, role: "welcome email header" }),
		image_generation_status: "none",
	});
	itemIds.welcome_email_id = welcome.id;
	items.push({ id: welcome.id, channel: "newsletter", role: "Welcome email", title: welcome.title, status: welcome.status, scheduled_at: welcome.scheduled_at, image_prompt: welcome.image_prompt });

	const followTitle = `Follow-up: what to do after ${leadMagnet}`;
	const follow: NewsletterDraft = saveNewsletterDraft({
		title: followTitle,
		body: emailHtml({ title: followTitle, business, leadMagnet, cta, offer, audience, pain, stage: "follow_up", sourceHtml: sources.html }),
		status,
		scheduled_at: dateTimeValue(addDays(start, 2), 10),
		persona_id: persona?.id || "",
		campaign,
		ai_model: "astro:lead-funnel-builder",
		source_research_job_id: sourceResearchId,
		source_references: sources.text,
		source_reference_data: sources.data,
		image_prompt: imagePrompt({ business, title: leadMagnet, audience, role: "follow-up email header" }),
		image_generation_status: "none",
	});
	itemIds.follow_up_email_id = follow.id;
	items.push({ id: follow.id, channel: "newsletter", role: "Follow-up email", title: follow.title, status: follow.status, scheduled_at: follow.scheduled_at, image_prompt: follow.image_prompt });

	const promoBlogTitle = `Why ${audience} should use ${leadMagnet}`;
	const promoBlogBody = landingPageHtml({
		title: promoBlogTitle,
		business,
		landingIdea: `Promote the lead magnet by explaining the cost of ${pain}.`,
		leadMagnet,
		cta,
		offer,
		audience,
		pain,
		proof,
		sourceHtml: sources.html,
	});
	const promoQuality = scoreContentQuality({ title: promoBlogTitle, body: promoBlogBody, channel: "blog" });
	const promoBlog: BlogDraft = saveBlogDraft({
		title: promoBlogTitle,
		body: promoBlogBody,
		status,
		scheduled_at: dateTimeValue(addDays(start, 1), 9),
		persona_id: persona?.id || "",
		campaign,
		ai_model: "astro:lead-funnel-builder",
		source_research_job_id: sourceResearchId,
		image_prompt: imagePrompt({ business, title: leadMagnet, audience, role: "blog promo cover" }),
		seo_title: promoBlogTitle,
		meta_description: `A blog promo for ${leadMagnet}.`,
		slug: campaignSlug(promoBlogTitle),
		natural_keywords: [topic, leadMagnet, "lead magnet"].join(", "),
		excerpt: `A promo article for ${leadMagnet}.`,
		source_references: sources.text,
		source_reference_data: sources.data,
		human_voice_score: promoQuality.human_voice.score,
		human_voice_warnings: promoQuality.human_voice.warnings.join("\n"),
		publish_readiness_score: promoQuality.score,
		approval_warnings: [...promoQuality.blockers, ...promoQuality.warnings].join("\n"),
		image_generation_status: "none",
	});
	itemIds.promo_blog_id = promoBlog.id;
	items.push({ id: promoBlog.id, channel: "blog", role: "Blog promo", title: promoBlog.title, status: promoBlog.status, scheduled_at: promoBlog.scheduled_at, image_prompt: promoBlog.image_prompt });

	for (const [index, channel] of socialChannels.entries()) {
		const social: SocialContentItem = saveSocialContentItem({
			title: `${channel.toUpperCase()} promo: ${leadMagnet}`,
			body: promoPost({ channel, leadMagnet, topic, cta, audience, pain }),
			channel,
			status,
			scheduled_at: dateTimeValue(addDays(start, index), 13 + index),
			persona_id: persona?.id || "",
			campaign,
			ai_model: "astro:lead-funnel-builder",
			source_research_job_id: sourceResearchId,
			source_references: sources.text,
			source_reference_data: sources.data,
			image_prompt: imagePrompt({ business, title: leadMagnet, audience, role: `${channel} promo post` }),
			image_generation_status: "none",
		});
		itemIds.social_item_ids.push(social.id);
		items.push({ id: social.id, channel, role: `${channel} promo`, title: social.title, status: social.status, scheduled_at: social.scheduled_at, image_prompt: social.image_prompt });
	}

	const summary = `Saved lead funnel with ${items.length} review item${items.length === 1 ? "" : "s"}: landing page idea, welcome email, follow-up email, blog promo, and social promos.`;
	const funnel = saveFunnel({
		id: funnelId,
		title,
		landing_page_idea: landingIdea,
		lead_magnet_title: leadMagnet,
		email_signup_cta: cta,
		persona_id: persona?.id || "",
		persona_label: personaLabel,
		offer,
		topic,
		status: "draft",
		item_ids_json: JSON.stringify(itemIds),
		summary,
	});

	return {
		ok: true,
		funnel,
		items,
		summary,
		recommendation: getAnalyticsRecommendation(),
	};
}

export function getFunnelDashboardData(): {
	funnels: LeadFunnel[];
	analytics: FunnelAnalyticsRecord[];
	recommendation: AnalyticsRecommendation;
	calendar_items: Array<{ id: string; title: string; channel: ContentChannel; status: string }>;
} {
	return {
		funnels: getLeadFunnels(20),
		analytics: getFunnelAnalytics(50),
		recommendation: getAnalyticsRecommendation(),
		calendar_items: getCalendarItems(100).map((item) => ({
			id: item.id,
			title: item.title,
			channel: item.channel,
			status: item.status,
		})),
	};
}
