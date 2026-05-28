import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { contextQualityReport, textToPoints, type BusinessProfile, type ContextQualityReport } from "../data/bdlp";
import {
	contextSourceLabel,
	getAiContextSettings,
	type AiContextSettings,
	type ContextSourceKey,
} from "./ai-context-settings-db";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import {
	contentChannelProfiles,
	getCalendarItems,
	type ContentCalendarItem,
	type ContentChannel,
} from "./content-calendar-db";
import {
	compareContentUniqueness,
	contentHistoryAvoidanceLines,
	loadContentUniquenessRecords,
	makeContentUniquenessRecord,
	uniquenessWarning,
	type ContentUniquenessRecord,
	type ContentUniquenessReport,
} from "./content-uniqueness";
import { saveBlogDraft } from "./blog-db";
import { buildBlogEditorialPackage, type BlogEditorialPackage } from "./blog-editorial-pipeline";
import { saveSocialContentItem } from "./content-item-db";
import { getServerEnvAny } from "./env";
import { getFreshNewsItems, getLatestNewsScanRun, type NewsItem, type NewsScanRun } from "./news-db";
import { getNewsletterDraft, getNewsletterDrafts, saveNewsletterDraft, type NewsletterDraft } from "./newsletter-db";
import { getMediaAssetsByIds, mediaAssetTextExcerpt } from "./media-db";
import { getPersonas, type Persona } from "./persona-db";
import { applyPromptOverride, logPromptAuditEvent, promptOverrideIdForKimiKind } from "./prompt-studio-db";
import { getLatestResearchJob, type ResearchBrief, type ResearchCitation, type ResearchCompetitor } from "./research-db";
import { getLatestSeoContentMap, type SeoContentMap } from "./seo-map-db";
import { scoreHumanVoice } from "./human-voice-score";
import { checkSourceClaims, sourceClaimCheckSummary, type SourceClaimCheckResult } from "./source-claim-checker";
import { parseSourceReferences, sourceReferenceDataJson, sourceReferenceText, type SourceReferenceRecord } from "./source-reference-utils";
import { getLatestWebsiteContext, type WebsiteContextScan } from "./website-context-db";

type JsonRecord = Record<string, unknown>;

export type KimiJobKind =
	| "calendar_batch"
	| "chat"
	| "newsletter_improvement"
	| "campaign_brief"
	| "persona_refinement"
	| "research_summary";

export type KimiJobStatus = "queued" | "running" | "complete" | "failed";

export type KimiArtifactType =
	| "calendar_draft"
	| "chat_reply"
	| "newsletter_improvement"
	| "campaign_brief"
	| "persona_refinement"
	| "research_summary";

export type KimiJobInput = {
	kind?: KimiJobKind | string;
	message?: string;
	history?: Array<{ role: string; content: string }>;
	channels?: unknown;
	count?: unknown;
	start_date?: unknown;
	duration_weeks?: unknown;
	posts_per_day?: unknown;
	post_time?: unknown;
	weekdays?: unknown;
	marketing_every_n?: unknown;
	content_mix?: unknown;
	humor_level?: unknown;
	use_fresh_news?: unknown;
	trend_angle?: unknown;
	campaign?: unknown;
	persona_id?: unknown;
	generation_notes?: unknown;
	target_newsletter_id?: unknown;
};

export type KimiJobOutput = {
	method: string;
	text: string;
	artifacts_saved: number;
	newsletter_drafts_saved: number;
	saved_draft_ids: string[];
	content_items_saved?: number;
	saved_content_item_ids?: string[];
	blog_drafts_saved?: number;
	saved_blog_draft_ids?: string[];
	social_images_generated?: number;
	social_images_blocked?: number;
	social_images_failed?: number;
};

export type KimiJob = {
	id: string;
	title: string;
	kind: KimiJobKind;
	status: KimiJobStatus;
	progress: number;
	stage: string;
	provider: string;
	model: string;
	prompt: string;
	input: KimiJobInput;
	output: KimiJobOutput | null;
	error: string;
	created_at: string;
	updated_at: string;
	completed_at: string | null;
};

export type KimiArtifact = {
	id: string;
	job_id: string;
	type: KimiArtifactType;
	title: string;
	body: string;
	channel: ContentChannel | "";
	status: string;
	scheduled_at: string;
	metadata: JsonRecord;
	created_at: string;
};

export type KimiContextCard = {
	label: string;
	title?: string;
	value?: string;
	items?: string[];
};

export type KimiWorkspaceSnapshot = {
	profile: BusinessProfile;
	quality: ContextQualityReport;
	personas: Persona[];
	latest_research: {
		id: string;
		status: string;
		sections: number;
		brief: ResearchBrief | null;
	};
	newsletter_drafts: NewsletterDraft[];
	calendar_items: ContentCalendarItem[];
	fresh_news: NewsItem[];
	news_scan: NewsScanRun | null;
	website_context: WebsiteContextScan | null;
	seo_content_map: SeoContentMap | null;
	context_settings: AiContextSettings;
	calendar_counts: {
		total: number;
		newsletters: number;
		blogs: number;
		social: number;
		review: number;
		approved: number;
		published: number;
	};
	context_summary: string;
	business_cards: KimiContextCard[];
	business_attachment_cards: KimiContextCard[];
	seo_cards: KimiContextCard[];
	research_cards: KimiContextCard[];
	website_cards: KimiContextCard[];
	persona_cards: KimiContextCard[];
	calendar_cards: KimiContextCard[];
};

type KimiJobRow = {
	id: string;
	title: string;
	kind: KimiJobKind;
	status: KimiJobStatus;
	progress: number;
	stage: string;
	provider: string;
	model: string;
	prompt: string;
	input: string;
	output: string | null;
	error: string;
	created_at: string;
	updated_at: string;
	completed_at: string | null;
};

type KimiArtifactRow = Omit<KimiArtifact, "metadata"> & {
	metadata: string | null;
};

type GeneratedItem = {
	channel: ContentChannel;
	title: string;
	body: string;
	scheduled_at: string;
	content_role: "helpful" | "news" | "marketing";
	hook?: string;
	why_it_works?: string;
	platform_notes?: string;
	trend_angle?: string;
	blog_brief?: string;
	blog_outline?: string;
	evidence_check?: string;
	copywriting_pass?: string;
	seo_title?: string;
	meta_description?: string;
	slug?: string;
	natural_keywords?: string;
	faq_block?: string;
	internal_link_suggestions?: string;
	excerpt?: string;
	brand_voice_pass?: string;
	readability_pass?: string;
	final_approval?: string;
	publish_readiness_score?: number;
	warnings?: string;
	visual_strategy?: string;
	image_negative_prompt?: string;
	image_prompt?: string;
	quality_score?: number;
	news_item_id?: string;
	source_labels: string[];
	source_references?: string[];
};

const kimiKinds: KimiJobKind[] = [
	"calendar_batch",
	"chat",
	"newsletter_improvement",
	"campaign_brief",
	"persona_refinement",
	"research_summary",
];
const kimiStatuses: KimiJobStatus[] = ["queued", "running", "complete", "failed"];
const artifactTypes: KimiArtifactType[] = [
	"calendar_draft",
	"chat_reply",
	"newsletter_improvement",
	"campaign_brief",
	"persona_refinement",
	"research_summary",
];
const contentChannels: ContentChannel[] = ["x", "linkedin", "threads", "newsletter", "blog"];
const weekdayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
let db: DatabaseSync | null = null;

function openKimiDb(): DatabaseSync {
	if (db) return db;

	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
	}

	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS kimi_jobs (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			kind TEXT NOT NULL DEFAULT 'campaign_brief',
			status TEXT NOT NULL DEFAULT 'queued',
			progress INTEGER NOT NULL DEFAULT 10,
			stage TEXT NOT NULL DEFAULT 'Queued',
			provider TEXT NOT NULL DEFAULT 'kimi',
			model TEXT NOT NULL DEFAULT '',
			prompt TEXT NOT NULL DEFAULT '',
			input TEXT NOT NULL DEFAULT '{}',
			output TEXT,
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			completed_at TEXT
		);

		CREATE INDEX IF NOT EXISTS kimi_jobs_created_at_idx
			ON kimi_jobs (created_at DESC);

		CREATE TABLE IF NOT EXISTS kimi_artifacts (
			id TEXT PRIMARY KEY,
			job_id TEXT NOT NULL DEFAULT '',
			type TEXT NOT NULL DEFAULT 'campaign_brief',
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT '',
			scheduled_at TEXT NOT NULL DEFAULT '',
			metadata TEXT,
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS kimi_artifacts_job_id_idx
			ON kimi_artifacts (job_id);

		CREATE INDEX IF NOT EXISTS kimi_artifacts_created_at_idx
			ON kimi_artifacts (created_at DESC);
	`);

	return db;
}

function nowIso(): string {
	return new Date().toISOString();
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
	if (!value) return fallback;

	try {
		return JSON.parse(value) as T;
	} catch {
		return fallback;
	}
}

function cleanText(value: unknown, limit = 6000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, limit);
}

function oneLine(value: unknown, limit = 180): string {
	return cleanText(value, limit).replace(/\s+/g, " ").trim();
}

function shortText(value: string, maxWords = 28): string {
	const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function htmlToText(value: string): string {
	return value
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function normalizeKind(value: unknown): KimiJobKind {
	const kind = String(value || "campaign_brief").trim();
	return kimiKinds.includes(kind as KimiJobKind) ? (kind as KimiJobKind) : "campaign_brief";
}

function normalizeStatus(value: unknown): KimiJobStatus {
	const status = String(value || "queued").trim();
	return kimiStatuses.includes(status as KimiJobStatus) ? (status as KimiJobStatus) : "queued";
}

function normalizeArtifactType(value: unknown): KimiArtifactType {
	const type = String(value || "campaign_brief").trim();
	return artifactTypes.includes(type as KimiArtifactType) ? (type as KimiArtifactType) : "campaign_brief";
}

function normalizeChannel(value: unknown): ContentChannel {
	const raw = String(value || "newsletter").trim().toLowerCase();
	const channel = raw === "linked in"
		? "linkedin"
		: raw === "twitter" || raw === "x/twitter"
			? "x"
			: raw;
	return contentChannels.includes(channel as ContentChannel) ? (channel as ContentChannel) : "newsletter";
}

function normalizeChannels(value: unknown): ContentChannel[] {
	const rawItems = Array.isArray(value)
		? value
		: String(value || "")
				.split(/[,\n]/)
				.map((item) => item.trim())
				.filter(Boolean);
	const channels = rawItems.map(normalizeChannel);
	const unique = [...new Set(channels)];
	return unique.length ? unique : ["newsletter"];
}

function normalizeWeekdays(value: unknown): number[] {
	const rawItems = Array.isArray(value)
		? value
		: String(value || "")
				.split(/[,\n]/)
				.map((item) => item.trim())
				.filter(Boolean);
	const weekdays = rawItems
		.map((item) => Number(item))
		.filter((item) => Number.isInteger(item) && item >= 1 && item <= 7);
	const unique = [...new Set(weekdays)].sort((left, right) => left - right);
	return unique.length ? unique : [1, 2, 3, 4, 5];
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.max(min, Math.min(max, Math.round(parsed)));
}

function normalizeDate(value: unknown): string {
	const raw = String(value || "").trim();
	return /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : new Date().toISOString().slice(0, 10);
}

function normalizeTime(value: unknown): string {
	const raw = String(value || "").trim();
	return /^\d{2}:\d{2}$/.test(raw) ? raw : "09:00";
}

function normalizeContentMix(value: unknown): "balanced" | "education_first" | "news_led" | "problem_solution" {
	const mix = String(value || "balanced").trim();
	return ["balanced", "education_first", "news_led", "problem_solution"].includes(mix)
		? (mix as "balanced" | "education_first" | "news_led" | "problem_solution")
		: "balanced";
}

const trendAngles = [
	"regulatory_change",
	"buyer_behavior",
	"competitor_move",
	"tech_shift",
	"seasonal_demand",
	"industry_debate",
] as const;

type TrendAngle = typeof trendAngles[number];

const trendAngleLabels: Record<TrendAngle, string> = {
	regulatory_change: "Regulatory change",
	buyer_behavior: "Buyer behavior",
	competitor_move: "Competitor move",
	tech_shift: "Tech shift",
	seasonal_demand: "Seasonal demand",
	industry_debate: "Industry debate",
};

function normalizeTrendAngle(value: unknown, fallback: TrendAngle | "auto" = "auto"): TrendAngle | "auto" {
	const raw = String(value || fallback).trim().toLowerCase().replace(/[\s-]+/g, "_");
	return raw === "auto" || trendAngles.includes(raw as TrendAngle) ? (raw as TrendAngle | "auto") : fallback;
}

function trendAngleForIndex(input: KimiJobInput, index: number): TrendAngle {
	const selected = normalizeTrendAngle(input.trend_angle);
	if (selected !== "auto") return selected;
	return trendAngles[index % trendAngles.length];
}

function trendAngleLabel(value: unknown): string {
	const angle = normalizeTrendAngle(value);
	return angle === "auto" ? "Auto-rotate trend angles" : trendAngleLabels[angle];
}

function normalizeHumorLevel(value: unknown): "light" | "medium" | "bold" {
	const level = String(value || "medium").trim();
	return ["light", "medium", "bold"].includes(level) ? (level as "light" | "medium" | "bold") : "medium";
}

function usesFreshNews(input: KimiJobInput): boolean {
	return String(input.use_fresh_news ?? "on") !== "off";
}

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

function dateTimeString(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:00`;
}

function buildScheduleSlots(input: KimiJobInput): string[] {
	const startDate = normalizeDate(input.start_date);
	const postTime = normalizeTime(input.post_time);
	const durationWeeks = clampInt(input.duration_weeks, 2, 1, 8);
	const postsPerDay = clampInt(input.posts_per_day ?? input.count, 1, 1, 5);
	const weekdays = normalizeWeekdays(input.weekdays);
	const start = new Date(`${startDate}T${postTime}:00`);
	const validStart = Number.isNaN(start.getTime()) ? new Date() : start;
	const slots: string[] = [];

	for (let day = 0; day < durationWeeks * 7; day += 1) {
		const date = new Date(validStart);
		date.setDate(validStart.getDate() + day);
		const weekday = date.getDay() === 0 ? 7 : date.getDay();
		if (!weekdays.includes(weekday)) continue;

		for (let index = 0; index < postsPerDay; index += 1) {
			const slot = new Date(date);
			slot.setHours(date.getHours() + index * 3);
			slots.push(dateTimeString(slot));
		}
	}

	return slots.slice(0, 90);
}

function marketingEveryNth(input: KimiJobInput): number {
	return clampInt(input.marketing_every_n, 4, 2, 12);
}

function contentRoleForIndex(
	index: number,
	input: KimiJobInput,
	freshNewsCount: number,
): "helpful" | "news" | "marketing" {
	const cadence = marketingEveryNth(input);
	if ((index + 1) % cadence === 0) return "marketing";

	const mix = normalizeContentMix(input.content_mix);
	if (freshNewsCount > 0 && usesFreshNews(input)) {
		if (mix === "news_led") return index % 2 === 0 ? "news" : "helpful";
		if (mix === "balanced" && index % 3 === 1) return "news";
	}

	return "helpful";
}

function joinItems(label: string, items: string[], limit = 5): string {
	const clean = items.map((item) => oneLine(item, 360)).filter(Boolean).slice(0, limit);
	return clean.length ? `${label}: ${clean.join(" | ")}` : "";
}

function sectionItems(brief: ResearchBrief | null, sectionId: string): string[] {
	const section = brief?.sections?.[sectionId];
	return Array.isArray(section?.items) ? section.items.map((item) => oneLine(item, 420)).filter(Boolean) : [];
}

function competitorItems(brief: ResearchBrief | null): string[] {
	const competitors = brief?.sections?.["competitor-analysis"]?.competitors;
	if (!Array.isArray(competitors)) return [];

	return competitors
		.slice(0, 6)
		.map((competitor) =>
			oneLine(
				[
					competitor.name,
					competitor.strengths ? `Strength: ${competitor.strengths}` : "",
					competitor.gaps ? `Gap: ${competitor.gaps}` : "",
				]
					.filter(Boolean)
					.join(". "),
				520,
			),
		)
		.filter(Boolean);
}

function selectedPersona(personas: Persona[], personaId = ""): Persona | null {
	return personas.find((persona) => persona.id === personaId) || personas[0] || null;
}

type SourcedList = {
	key: ContextSourceKey;
	label: string;
	items: string[];
};

function sourceWeight(settings: AiContextSettings, key: ContextSourceKey): number {
	return Number(settings[key]) || 0;
}

function cleanSourceItems(items: string[]): string[] {
	return items.map((item) => oneLine(item, 520)).filter(Boolean);
}

function pickSourced(
	settings: AiContextSettings,
	groups: SourcedList[],
	index: number,
	fallback: string,
): { value: string; label: string } {
	const usable = groups
		.map((group) => ({ ...group, items: cleanSourceItems(group.items) }))
		.filter((group) => group.items.length > 0)
		.sort((left, right) => sourceWeight(settings, right.key) - sourceWeight(settings, left.key));
	const selected = usable[0];
	if (!selected) return { value: fallback, label: "Local Fallback" };
	return {
		value: selected.items[index % selected.items.length],
		label: selected.label,
	};
}

function sourceLabels(...labels: Array<string | undefined | null>): string[] {
	return [...new Set(labels.map((label) => oneLine(label, 80)).filter(Boolean))];
}

function publicHttpUrl(value: unknown): string {
	const raw = String(value || "").trim();
	if (!raw) return "";
	try {
		const url = new URL(raw);
		if (url.protocol !== "http:" && url.protocol !== "https:") return "";
		url.hash = "";
		return url.toString();
	} catch {
		return "";
	}
}

function sourceReferenceLine(label: unknown, url: unknown, detail: unknown = ""): string {
	const href = publicHttpUrl(url);
	if (!href) return "";
	const cleanLabel = oneLine([label, detail].filter(Boolean).join(" | "), 240) || href;
	return `${cleanLabel} - ${href}`;
}

function sourceReferenceUrl(value: unknown): string {
	const match = String(value || "").match(/https?:\/\/[^\s<>"')]+/i);
	return match ? publicHttpUrl(match[0].replace(/[),.]+$/, "")) : "";
}

function sourceReferenceLabel(value: string): string {
	const url = sourceReferenceUrl(value);
	if (!url) return oneLine(value, 180);
	return oneLine(value.replace(url, "").replace(/[-:|\s]+$/g, "").trim(), 180) || url;
}

function sourceReferences(...references: Array<unknown>): string[] {
	const seen = new Set<string>();
	const output: string[] = [];
	for (const reference of references.flatMap((item) => Array.isArray(item) ? item : [item])) {
		const clean = cleanText(reference, 1000).replace(/\s+/g, " ").trim();
		if (!clean || /^n\/?a$|^none$/i.test(clean)) continue;
		const url = sourceReferenceUrl(clean);
		const key = (url || clean).toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		output.push(clean);
	}
	return output;
}

function splitSourceReferenceLines(value: unknown): string[] {
	return cleanText(value, 3000)
		.split(/\n+/)
		.map((line) => line.replace(/^[-*]\s+/, "").trim())
		.filter(Boolean);
}

function newsSourceReference(item: NewsItem | null | undefined): string {
	if (!item || item.source === "local research fallback") return "";
	return sourceReferenceLine(item.title || item.source, item.url, [item.source, item.published_at].filter(Boolean).join(" | "));
}

function websiteSourceReferences(snapshot: KimiWorkspaceSnapshot, limit = 4): string[] {
	return sourceReferences(
		...(snapshot.website_context?.pages || [])
			.filter((page) => publicHttpUrl(page.url))
			.slice(0, limit)
			.map((page) => sourceReferenceLine(page.title || page.page_type || "Website page", page.url, page.page_type)),
	);
}

function researchCitationReferences(snapshot: KimiWorkspaceSnapshot, limit = 4): string[] {
	const citations = (snapshot.latest_research.brief?.sections?.["citations-sources"]?.citations || []) as ResearchCitation[];
	return sourceReferences(
		...citations
			.filter((citation) => publicHttpUrl(citation.url))
			.slice(0, limit)
			.map((citation) => sourceReferenceLine(citation.label || "Research source", citation.url, citation.type)),
	);
}

function competitorSourceReferences(snapshot: KimiWorkspaceSnapshot, limit = 4): string[] {
	const competitors = (snapshot.latest_research.brief?.sections?.["competitor-analysis"]?.competitors || []) as ResearchCompetitor[];
	return sourceReferences(
		...competitors
			.filter((competitor) => publicHttpUrl(competitor.url))
			.slice(0, limit)
			.map((competitor) => sourceReferenceLine(competitor.name || "Competitor source", competitor.url, "Competitor page")),
	);
}

function seoSourceReferences(snapshot: KimiWorkspaceSnapshot, limit = 4): string[] {
	const keywords = snapshot.seo_content_map?.payload.keywords || [];
	return sourceReferences(
		...keywords
			.filter((keyword) => publicHttpUrl(keyword.recommended_page))
			.slice(0, limit)
			.map((keyword) => sourceReferenceLine(keyword.phrase || "SEO target page", keyword.recommended_page, keyword.intent_label)),
	);
}

function sourceReferencesForSnapshot(snapshot: KimiWorkspaceSnapshot, limit = 8): string[] {
	return sourceReferences(
		...snapshot.fresh_news.slice(0, 4).map(newsSourceReference),
		...websiteSourceReferences(snapshot, 4),
		...researchCitationReferences(snapshot, 4),
		...competitorSourceReferences(snapshot, 4),
		...seoSourceReferences(snapshot, 4),
	).slice(0, limit);
}

function sourceReferencesForGeneratedItem(item: GeneratedItem, snapshot: KimiWorkspaceSnapshot): string[] {
	const labelText = (item.source_labels || []).join(" ").toLowerCase();
	const refs: string[] = [...(item.source_references || [])];
	const selectedNews = item.news_item_id
		? snapshot.fresh_news.find((news) => news.id === item.news_item_id)
		: null;

	if (selectedNews) refs.push(newsSourceReference(selectedNews));
	if (!selectedNews && (item.content_role === "news" || labelText.includes("fresh news"))) {
		refs.push(...snapshot.fresh_news.slice(0, item.channel === "x" ? 1 : 2).map(newsSourceReference));
	}
	if (labelText.includes("website context")) refs.push(...websiteSourceReferences(snapshot, 2));
	if (labelText.includes("research brief")) refs.push(...researchCitationReferences(snapshot, 3), ...competitorSourceReferences(snapshot, 2));
	if (labelText.includes("seo content map")) refs.push(...seoSourceReferences(snapshot, 2));

	const uniqueRefs = sourceReferences(...refs);
	const fallbackRefs = item.channel === "newsletter" || item.channel === "blog"
		? sourceReferencesForSnapshot(snapshot, 4)
		: [];
	return sourceReferences(...uniqueRefs, ...(uniqueRefs.length ? [] : fallbackRefs)).slice(0, item.channel === "x" ? 1 : 6);
}

function sourceUsageForGeneratedItem(record: SourceReferenceRecord, item: GeneratedItem): string {
	const trendAngle = item.trend_angle ? trendAngleLabel(item.trend_angle) : "";
	const role = contentRoleLabel(item.content_role);
	if (record.origin === "news") return [trendAngle || "Trend signal", role].filter(Boolean).join(" / ");
	if (record.origin === "website") return "website context for service, proof, CTA, or brand voice";
	if (record.origin === "seo") return item.channel === "blog" ? "SEO/search intent for article topic" : "SEO/search intent for audience language";
	if (record.origin === "competitor") return "competitor/market comparison angle";
	if (record.origin === "research") return "research grounding for audience pain, claim, or market signal";
	return role;
}

function sourceProvenanceForGeneratedItem(sources: unknown, item: GeneratedItem): SourceReferenceRecord[] {
	return parseSourceReferences(sources).map((record) => {
		const usedFor = record.used_for && record.used_for !== "content grounding"
			? record.used_for
			: sourceUsageForGeneratedItem(record, item);
		return {
			...record,
			used_for: usedFor,
		};
	});
}

function sourceReferencesListHtml(sources: string[], className: string, title = "Sources"): string {
	const linked = sourceReferences(...sources).filter((source) => sourceReferenceUrl(source));
	if (!linked.length) return "";
	const items = linked
		.map((source) => {
			const href = sourceReferenceUrl(source);
			const label = sourceReferenceLabel(source);
			return `<li><a href="${escapeHtml(href)}" target="_blank" rel="noreferrer">${escapeHtml(label)}</a></li>`;
		})
		.join("");
	return `<section class="${className}"><h2>${escapeHtml(title)}</h2><ul>${items}</ul></section>`;
}

function ensureHtmlSourceSection(html: string, sources: string[], className: string, title = "Sources"): string {
	const section = sourceReferencesListHtml(sources, className, title);
	if (!section) return html;
	const urls = sourceReferences(...sources).map(sourceReferenceUrl).filter(Boolean);
	if (urls.length && urls.every((url) => html.includes(url))) return html;
	if (/<\/body>/i.test(html)) return html.replace(/<\/body>/i, `${section}</body>`);
	return `${html}${section}`;
}

function appendSocialSourceReference(value: string, channel: ContentChannel, sources: string[]): string {
	const firstSource = sourceReferences(...sources).find((source) => sourceReferenceUrl(source));
	if (!firstSource) return value;
	const url = sourceReferenceUrl(firstSource);
	if (!url || value.includes(url)) return value;
	const label = sourceReferenceLabel(firstSource);
	if (channel === "x") {
		const sourceLine = `Ref: ${url}`;
		const base = compactXPost(value.replace(/^(Source|Ref):\s.*$/gim, "").trim());
		const joined = `${base}\n\n${sourceLine}`.trim();
		if (joined.length <= 275) return joined;
		const limit = Math.max(24, 275 - sourceLine.length - 2);
		const shortened = base.slice(0, limit).replace(/\s+\S*$/, "").trim();
		return `${shortened}\n\n${sourceLine}`.trim();
	}
	if (channel === "threads") {
		return `${value.trim()}\n\nSource I used: ${label}\n${url}`.trim();
	}
	if (channel === "linkedin") {
		return `${value.trim()}\n\nSource: ${label}\n${url}`.trim();
	}
	return `${value.trim()}\n\nSource: ${label}\n${url}`.trim();
}

function firstMeaningfulLine(value: string): string {
	return value
		.split(/\n+/)
		.map((line) => stripOuterQuotes(line).replace(/^[-*]\s+/, "").trim())
		.find(Boolean) || "";
}

function relevanceTokens(value: string): string[] {
	const stopwords = new Set([
		"about",
		"after",
		"also",
		"business",
		"clear",
		"client",
		"clients",
		"content",
		"conversion",
		"education",
		"africa",
		"gauteng",
		"growth",
		"help",
		"helps",
		"modern",
		"need",
		"needs",
		"offer",
		"private",
		"south",
		"service",
		"services",
		"solution",
		"solutions",
		"support",
		"system",
		"team",
		"trust",
		"website",
		"where",
		"without",
		"with",
		"your",
	]);
	return [...new Set(value
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, " ")
		.split(/\s+/)
		.map((token) => token.replace(/^-+|-+$/g, ""))
		.filter((token) => token.length >= 5 && !stopwords.has(token)))];
}

function websiteContextMatchesProfile(snapshot: KimiWorkspaceSnapshot): boolean {
	const website = snapshot.website_context;
	if (!website) return false;
	const profile = snapshot.profile;
	const profileTokens = relevanceTokens([
		profile.business_name,
		profile.industry,
		profile.target_segments,
		profile.ideal_customer_profile,
		profile.market_position,
	].join(" "));
	const websiteTokens = new Set(relevanceTokens([
		website.domain,
		website.services,
		website.content_themes,
		website.important_context,
	].join(" ")));
	if (profile.business_name && website.domain.toLowerCase().includes(profile.business_name.toLowerCase().replace(/\s+/g, ""))) return true;
	return profileTokens.filter((token) => websiteTokens.has(token)).length >= 2;
}

function businessVisualContext(profile: BusinessProfile): string {
	const offer = String(profile.offer_summary || "").split(/\n\s*\[Website Context\]/i)[0];
	return shortText([offer, profile.differentiation, profile.market_position].filter(Boolean).join(" "), 38);
}

function visualBrandLanguage(snapshot: KimiWorkspaceSnapshot): string {
	const website = websiteContextMatchesProfile(snapshot) ? snapshot.website_context : null;
	const colors = website?.colors?.slice(0, 5).join(", ") || [snapshot.profile.brand_primary, snapshot.profile.brand_secondary].filter(Boolean).join(", ");
	const fonts = website?.fonts?.slice(0, 3).join(", ");
	const voice = website?.brand_voice || snapshot.profile.brand_voice;
	return [
		colors ? `brand colors: ${colors}` : "",
		fonts ? `font feeling: ${fonts}` : "",
		voice ? `brand voice: ${shortText(voice, 26)}` : "",
	].filter(Boolean).join("; ");
}

function industryVisualLanguage(profile: BusinessProfile): string {
	const haystack = [
		profile.industry,
		profile.short_description,
		profile.offer_summary,
		profile.target_segments,
		profile.ideal_customer_profile,
	].join(" ").toLowerCase();
	if (/\bdental|dentist|orthodont|implant|clinic|practice|patient\b/.test(haystack)) {
		return [
			"private dental practice setting",
			"calm reception or consultation environment",
			"ethical patient education mood",
			"dentist, practice manager, or patient shown naturally",
			"clean treatment-room details without graphic clinical procedures",
			"trust signals such as warm eye contact, tidy spaces, and professional care",
		].join(", ");
	}
	if (/\bmedical|health|clinic|doctor|patient|wellness\b/.test(haystack)) {
		return "professional healthcare setting, calm human care, clean environment, trust and reassurance, no graphic medical imagery";
	}
	if (/\bsaas|software|automation|technology|tech|ai\b/.test(haystack)) {
		return "modern work environment, team planning, abstract automation cues, clean operations context, avoid fake dashboards and readable UI";
	}
	if (/\bproperty|real estate|construction|architecture|interior\b/.test(haystack)) {
		return "real spaces, architectural detail, natural materials, professional consultation, clear sense of place";
	}
	return "realistic business environment, relevant people and spaces, trustworthy service context, clean premium composition";
}

function stableIndex(value: string, length: number): number {
	if (length <= 1) return 0;
	let hash = 2166136261;
	for (let index = 0; index < value.length; index += 1) {
		hash ^= value.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return Math.abs(hash) % length;
}

function visualVariationForItem(item: GeneratedItem): string {
	const topic = `${item.title} ${item.hook || ""} ${item.body}`.toLowerCase();
	const channelCue = item.channel === "blog"
		? "wide editorial cover composition with open space on one side"
		: item.channel === "newsletter"
			? "calm hero-image composition with soft horizontal depth"
			: item.channel === "linkedin"
				? "premium square social composition, editorial and human"
				: item.channel === "threads"
					? "intimate close-range social image, simple and conversational"
					: "simple high-contrast social image with one clear visual idea";
	const roleCue = item.content_role === "marketing"
		? "subtle offer context without looking like an advert"
		: item.content_role === "news"
			? "timely editorial feel without newsroom props or headlines"
			: "educational and useful, showing the idea rather than selling it";
	const specific = [
		{
			test: /\btrust|proof|review|reputation|confidence|credibility|patient[- ]centric\b/,
			scene: "a calm consultation moment between a dentist and an adult patient, warm eye contact, hands resting naturally on the desk",
		},
		{
			test: /\bcontent|newsletter|social|education|educate|message|communication|automation|calendar|strategy\b/,
			scene: "a practice manager planning patient education content with blank color blocks and a closed laptop nearby, no readable paper or screen text",
		},
		{
			test: /\bimplant|orthodont|cosmetic|treatment|case|consultation|journey\b/,
			scene: "a clean dental treatment-room detail with dental chair, soft daylight, clinician in background, no active procedure and no clinical close-up",
		},
		{
			test: /\benquiry|follow[- ]up|booking|front desk|conversion|website|phone|lead\b/,
			scene: "a welcoming dental reception moment with front-desk staff and a patient entering, relaxed posture, no signage or readable documents",
		},
		{
			test: /\bcompetition|market|growth|positioning|private practice|suburb|buyer|owner\b/,
			scene: "a practice owner and manager in a quiet reception area discussing growth calmly, natural body language, no charts or dashboards",
		},
		{
			test: /\bmistake|trap|avoid|problem|risk|noise|overwhelm\b/,
			scene: "a thoughtful empty consultation room with two chairs, warm light, and a subtle sense of clarity after complexity",
		},
	].find((entry) => entry.test.test(topic))?.scene;
	const fallbackScenes = [
		"airy dental reception with layered depth, soft daylight, premium but lived-in details",
		"close-up of clean dental practice materials and neutral brand-color accents, no text, no labels",
		"dentist and practice manager walking through a calm clinic hallway, hands relaxed and mostly out of frame",
		"adult patient seated comfortably in consultation room, clinician listening, no procedure, no exaggerated smile",
		"minimal object-led scene showing appointment flow through abstract shapes, cards without text, and warm natural light",
		"quiet treatment room detail with chair and soft background blur, professional and reassuring",
	];
	const scene = specific || fallbackScenes[stableIndex(`${item.channel}|${item.title}|${item.body}`, fallbackScenes.length)];
	return `Visual variation: ${scene}. Composition: ${channelCue}; ${roleCue}.`;
}

function imageVisualStrategyForItem(item: GeneratedItem): { visual_type: string; strategy: string; crop: string; negative_prompt: string } {
	const topic = `${item.title} ${item.hook || ""} ${htmlToText(item.body)}`.toLowerCase();
	const crop = item.channel === "blog"
		? "wide 16:9 blog cover crop with calm negative space for a real title overlay"
		: item.channel === "newsletter"
			? "wide horizontal newsletter hero crop with space for a real headline overlay"
			: "square 1:1 social crop, readable at feed size, with clean empty space for software text overlay";
	let visualType = "editorial blog cover";
	if (/\btrust|proof|review|credibility|confidence|reassurance|testimonial\b/.test(topic)) {
		visualType = "trust/proof visual";
	} else if (/\bproblem|risk|mistake|trap|avoid|overwhelm|noise\b/.test(topic)) {
		visualType = "problem/solution visual";
	} else if (/\bservice|treatment|implant|orthodont|consultation|booking|enquiry|follow[- ]up\b/.test(topic)) {
		visualType = "product/service detail";
	} else if (/\boffice|clinic|practice|team|desk|reception|workspace|operations\b/.test(topic)) {
		visualType = "office/clinic setting";
	} else if (/\bpatient|buyer|owner|manager|dentist|person|people|relationship\b/.test(topic)) {
		visualType = "human scene";
	} else if (/\beducation|guide|framework|steps|strategy|automation|content|calendar\b/.test(topic)) {
		visualType = "abstract educational visual";
	}
	const strategy = [
		`Visual type: ${visualType}.`,
		`Crop/aspect ratio: ${crop}.`,
		"Use business niche context, realistic spaces, natural materials, and one clear idea.",
		"Do not depend on readable screens, documents, charts, logos, signs, or typography.",
	].join(" ");
	const negative_prompt = [
		"readable text, fake text, broken letters, numbers, watermark, logo, signature, document, poster, sign, chart, graph, UI, screen",
		"close-up hands, extra fingers, missing fingers, fused fingers, extra arms, warped face, duplicate person, deformed anatomy",
		"graphic procedure, exaggerated smile, clutter, blurry, low quality, stock-photo gloss, surreal props",
	].join(", ");
	return { visual_type: visualType, strategy, crop, negative_prompt };
}

function buildImagePromptForItem(item: GeneratedItem, snapshot: KimiWorkspaceSnapshot): string {
	const profile = snapshot.profile;
	const website = websiteContextMatchesProfile(snapshot) ? snapshot.website_context : null;
	const businessServices = businessVisualContext(profile);
	const services = website ? textToPoints(website.services).slice(0, 4).join(", ") : businessServices;
	const brand = visualBrandLanguage(snapshot);
	const industryVisuals = industryVisualLanguage(profile);
	const imageKind = item.channel === "blog"
		? "blog cover image"
		: item.channel === "newsletter"
			? "newsletter hero image"
			: "social image";
	const roleCue = item.content_role === "marketing"
		? "subtle commercial intent, helpful offer context, no hard-sell visual language"
		: item.content_role === "news"
			? "timely editorial marketing visual, informed and current without looking like a news broadcast"
			: "educational organic social visual, useful and human";
	const visualStrategy = imageVisualStrategyForItem(item);
	return [
		`Create one premium ${imageKind} for ${profile.business_name || "the brand"}.`,
		visualStrategy.strategy,
		`Post hook: ${item.hook || firstMeaningfulLine(item.body)}.`,
		`Core idea: ${shortText(item.body, 52)}.`,
		`Audience: ${shortText(profile.ideal_customer_profile || profile.target_segments, 34)}.`,
		services ? `Relevant services/context: ${services}.` : "",
		`Industry visual direction: ${industryVisuals}.`,
		visualVariationForItem(item),
		brand ? `Visual brand guide: ${brand}.` : "",
		`Style: realistic, clean, premium, warm, high trust, natural light, uncluttered composition, ${roleCue}.`,
		"Composition: one clear subject, realistic camera perspective, enough negative space for platform captions outside the image.",
		"People are welcome when useful, but keep them natural: one or two people, relaxed hands, hands not close to the camera, full normal anatomy, no crowded group poses.",
		"Text policy: do not place words, letters, numbers, logos, charts, labels, signs, posters, UI, or document text inside the image. The social caption supplies the wording.",
		"Anatomy rules: no extra arms, extra hands, extra fingers, fused fingers, missing fingers, distorted hands, warped faces, duplicate people, or unnatural limbs.",
		`Negative prompt guidance: ${visualStrategy.negative_prompt}.`,
		"Do not show graphic medical procedures, exaggerated smiles, hype, stock-photo gloss, fake logos, fake UI, or broken typography.",
	].filter(Boolean).join(" ");
}

function qualityScoreForItem(item: GeneratedItem): number {
	const body = item.channel === "newsletter" || item.channel === "blog"
		? item.body
		: formatSocialPostForChannel(item.body, item.channel);
	if (item.channel === "blog") {
		let score = 54;
		const words = blogWordCount(body);
		const h2s = blogHeadingCount(body);
		if (/<h1\b/i.test(body)) score += 8;
		if (h2s >= 4) score += 14;
		if (words >= 650) score += 10;
		if (words >= 900) score += 5;
		if (/\b(proof|verify|evidence|claim|context|check)\b/i.test(htmlToText(body))) score += 8;
		if (/\b(next step|conclusion|practical|what to do)\b/i.test(htmlToText(body))) score += 6;
		if (/\b(example|scenario|mistake|trade[- ]off|tension|decision|workflow|handoff)\b/i.test(htmlToText(body))) score += 5;
		if (item.seo_title || item.meta_description || item.slug) score += 5;
		if (!/\b(unlock|transform|elevate|game[- ]changer|in today's world|in today's digital landscape|cutting[- ]edge|revolutionize|seamless)\b/i.test(body)) score += 5;
		return Math.max(0, Math.min(96, score));
	}
	const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
	const hook = item.hook || firstMeaningfulLine(body);
	let score = 55;
	if (hook.split(/\s+/).filter(Boolean).length >= 4 && hook.split(/\s+/).filter(Boolean).length <= 12) score += 10;
	if (/\n\n/.test(body)) score += 8;
	if (lines.some((line) => /^-\s+/.test(line))) score += 8;
	if (/\b(practical|useful|instead|takeaway|what to do|move|step|proof|trust|buyer|audience)\b/i.test(body)) score += 8;
	if (/\b(example|mistake|trade[- ]off|tension|workflow|handoff|decision|real|actually|when)\b/i.test(body)) score += 6;
	if (!/\b(unlock|transform|elevate|game[- ]changer|did you know|in today's world|in today's digital landscape|stay tuned|cutting[- ]edge|revolutionize|seamless)\b/i.test(body)) score += 6;
	if (item.content_role === "marketing" && /\b(review|call|audit|next step|offer|book|start)\b/i.test(body)) score += 5;
	if (body.length > 220 && body.length < 1800) score += 5;
	if (isWeakSocialBody(body)) score -= 22;
	return Math.max(0, Math.min(96, score));
}

function isWeakSocialBody(value: string): boolean {
	const body = value.toLowerCase();
	const weakPhrases = [
		"did you know",
		"are you ready",
		"in today's world",
		"elevate your",
		"unlock",
		"transform your",
		"stand out",
		"drive growth",
		"cutting edge",
		"revolutionize",
		"seamless",
		"in today's digital landscape",
		"contact us",
		"start a conversation",
		"at brightpath",
		"we understand",
		"that's why we've",
	];
	const weakPhraseHits = weakPhrases.filter((phrase) => body.includes(phrase)).length;
	const hasBullets = /^-\s+/m.test(value);
	const hasUsefulTurn = /\b(instead|practical|what to do|move|takeaway|proof|trust|buyer tension|next step)\b/i.test(value);
	const firstLine = firstMeaningfulLine(value).toLowerCase();
	const weakHook = /^(is|are|do|does|did|can|want|looking|ready)\b/.test(firstLine) || firstLine.includes("?");
	return weakPhraseHits >= 2 || (!hasBullets && !hasUsefulTurn) || weakHook;
}

function whyItemWorks(item: GeneratedItem): string {
	const reasons = [
		`Role: ${contentRoleLabel(item.content_role)}.`,
		`Hook: ${item.hook || firstMeaningfulLine(item.body)}.`,
		item.source_labels.length ? `Grounded in ${item.source_labels.join(", ")}.` : "",
		item.content_role === "marketing"
			? "It gives value before making a low-pressure offer."
			: item.content_role === "news"
				? "It turns a timely signal into a practical audience takeaway."
				: "It teaches one useful idea instead of trying to sell too early.",
	].filter(Boolean);
	return reasons.join(" ");
}

function platformNotesForChannel(channel: ContentChannel): string {
	if (channel === "linkedin") return "LinkedIn format: structured, professional, insight-led, with useful spacing and a low-pressure final line.";
	if (channel === "x") return "X format: one short idea under 275 characters, no fluff, no generic CTA.";
	if (channel === "threads") return "Threads format: warmer conversational blocks that feel natural and easy to read.";
	if (channel === "newsletter") return "Newsletter format: relationship-building, useful, and written as a helpful note rather than a broadcast.";
	if (channel === "blog") return "Blog format: deeper, search-friendly, proof-aware, with clear sections and a human approval pass.";
	return "Channel format applied.";
}

function isPlaceholderGeneratedTitle(value: string): boolean {
	return /\b(blog|newsletter|linkedin|threads|x)\s+(helpful|offer|news angle|marketing)\s+post\s+\d+\b/i.test(value)
		|| /\btesting\b/i.test(value)
		|| /\bpost\s+\d+\b/i.test(value);
}

function replacementTitleForItem(item: GeneratedItem, snapshot: KimiWorkspaceSnapshot): string {
	const text = htmlToText(item.body);
	const firstReadableLine = text
		.split(/(?<=[.!?])\s+|\n+/)
		.map((line) => oneLine(line, 140))
		.find((line) => line.length > 24 && !isPlaceholderGeneratedTitle(line) && !/^brightpxl$/i.test(line));
	const topic = cleanGeneratedTopic(item.seo_title || firstReadableLine || item.hook || item.title, snapshot.profile.industry || "the buyer decision");
	return questionTitleFromTopic(topic, audienceLabel(snapshot.profile, null), item.content_role);
}

function enrichGeneratedItem(item: GeneratedItem, snapshot: KimiWorkspaceSnapshot): GeneratedItem {
	const title = item.channel === "blog" && isPlaceholderGeneratedTitle(item.title)
		? replacementTitleForItem(item, snapshot)
		: item.title;
	const source_references = sourceReferences(...(item.source_references || []), ...sourceReferencesForGeneratedItem(item, snapshot));
	let body = item.channel === "newsletter" || item.channel === "blog" ? item.body : formatSocialPostForChannel(item.body, item.channel);
	if (item.channel === "newsletter" && /<html|<section|<p|<h1/i.test(body)) {
		body = ensureHtmlSourceSection(body, source_references, "newsletter-sources");
	} else if (item.channel !== "newsletter" && item.channel !== "blog") {
		body = appendSocialSourceReference(body, item.channel, source_references);
		body = item.channel === "x" ? body : formatSocialPostForChannel(body, item.channel);
	}
	const hook = stripOuterQuotes(item.hook || firstMeaningfulLine(body));
	const platform_notes = item.platform_notes || platformNotesForChannel(item.channel);
	const base = {
		...item,
		title,
		body,
		hook,
		platform_notes,
		source_references,
		why_it_works: item.why_it_works || whyItemWorks({ ...item, body, hook }),
	};
	const withPrompts = {
		...base,
		image_prompt: buildImagePromptForItem(base, snapshot),
	};
	return {
		...withPrompts,
		quality_score: item.quality_score || qualityScoreForItem(withPrompts),
	};
}

function jobFromRow(row: KimiJobRow): KimiJob {
	return {
		id: row.id,
		title: row.title,
		kind: normalizeKind(row.kind),
		status: normalizeStatus(row.status),
		progress: Number(row.progress) || 0,
		stage: row.stage,
		provider: row.provider || "kimi",
		model: row.model,
		prompt: row.prompt || "",
		input: parseJson<KimiJobInput>(row.input, {}),
		output: parseJson<KimiJobOutput | null>(row.output, null),
		error: row.error || "",
		created_at: row.created_at,
		updated_at: row.updated_at,
		completed_at: row.completed_at,
	};
}

function artifactFromRow(row: KimiArtifactRow): KimiArtifact {
	const channel = String(row.channel || "").trim();
	return {
		...row,
		type: normalizeArtifactType(row.type),
		channel: contentChannels.includes(channel as ContentChannel) ? (channel as ContentChannel) : "",
		metadata: parseJson<JsonRecord>(row.metadata, {}),
	};
}

function getKimiApiKey(): string {
	return getServerEnvAny(["BDLP_KIMI_API_KEY", "KIMI_API_KEY"]);
}

export function getKimiSettings(): { configured: boolean; provider: string; model: string; fast_model: string; base_url: string } {
	return {
		configured: Boolean(getKimiApiKey()),
		provider: "kimi",
		model: getServerEnvAny(["BDLP_KIMI_MODEL", "KIMI_MODEL"], "kimi-k2.6"),
		fast_model: getServerEnvAny(["BDLP_KIMI_FAST_MODEL", "KIMI_FAST_MODEL"], "moonshot-v1-8k"),
		base_url: getServerEnvAny(["BDLP_KIMI_BASE_URL", "KIMI_BASE_URL"], "https://api.moonshot.ai/v1").replace(/\/+$/, ""),
	};
}

function kimiTemperature(model: string): number {
	return model.startsWith("kimi-k2") ? 1 : 0.3;
}

export function kimiSystemPrompt(): string {
	return "You are Kimi inside BDLP. Be concise, practical, grounded in the provided workspace context, and link public source URLs whenever you use news, website, article, blog, or social-source material. Avoid AI-sounding filler and write like a useful person, not a brochure.";
}

async function callKimiModel(prompt: string, model: string, maxTokens: number, timeoutMs: number): Promise<{ text: string; model: string }> {
	const apiKey = getKimiApiKey();
	if (!apiKey) throw new Error("Kimi API key is not configured.");

	const settings = getKimiSettings();
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetch(`${settings.base_url}/chat/completions`, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				model,
				messages: [
					{
						role: "system",
						content: applyPromptOverride("kimi.system", kimiSystemPrompt()),
					},
					{
						role: "user",
						content: prompt,
					},
				],
				temperature: kimiTemperature(model),
				max_tokens: maxTokens,
				stream: false,
			}),
			signal: controller.signal,
		});
		const body = (await response.json().catch(() => ({}))) as JsonRecord;

		if (!response.ok) {
			const message = body.error && typeof body.error === "object" && "message" in body.error
				? String((body.error as JsonRecord).message)
				: "Kimi returned an unsuccessful response.";
			throw new Error(message);
		}

		const choices = Array.isArray(body.choices) ? body.choices : [];
		const content = choices[0]?.message?.content;
		if (!content) throw new Error(`Kimi model ${model} did not return visible generated text.`);

		return {
			text: cleanText(content, 16000),
			model,
		};
	} finally {
		clearTimeout(timeout);
	}
}

async function callKimi(prompt: string, deepRequest: boolean): Promise<{ text: string; model: string } | null> {
	const apiKey = getKimiApiKey();
	if (!apiKey) return null;

	const settings = getKimiSettings();
	const preferredModel = deepRequest ? settings.model : settings.fast_model;
	const models = Array.from(new Set([preferredModel, settings.fast_model].filter(Boolean)));
	let lastError: Error | null = null;

	for (const model of models) {
		try {
			const isDeepModel = deepRequest && model === settings.model;
			return await callKimiModel(prompt, model, isDeepModel ? 3600 : 1800, isDeepModel ? 90000 : 45000);
		} catch (error) {
			lastError = error instanceof Error ? error : new Error("Kimi generation failed.");
		}
	}

	if (lastError) throw lastError;
	return null;
}

export async function generateKimiText(prompt: string, deepRequest = false): Promise<{ text: string; model: string } | null> {
	return callKimi(prompt, deepRequest);
}

export function buildKimiWorkspaceSnapshot(): KimiWorkspaceSnapshot {
	const profile = getBusinessProfile();
	const quality = contextQualityReport(profile);
	const personas = getPersonas();
	const latestResearch = getLatestResearchJob();
	const latestBrief = latestResearch?.brief ?? null;
	const newsletterDrafts = getNewsletterDrafts(24);
	const calendarItems = getCalendarItems(48);
	const freshNews = getFreshNewsItems(12);
	const newsScan = getLatestNewsScanRun();
	const websiteContext = getLatestWebsiteContext();
	const seoContentMap = getLatestSeoContentMap();
	const businessAttachments = getMediaAssetsByIds(profile.research_attachment_ids);
	const contextSettings = getAiContextSettings();
	const socialItems = calendarItems.filter((item) => item.content_type === "social_post");
	const blogItems = calendarItems.filter((item) => item.content_type === "blog_post");
	const calendarCounts = {
		total: calendarItems.length,
		newsletters: newsletterDrafts.length,
		blogs: blogItems.length,
		social: socialItems.length,
		review: calendarItems.filter((item) => item.status === "review").length,
		approved: calendarItems.filter((item) => item.status === "approved").length,
		published: calendarItems.filter((item) => item.status === "published").length,
	};
	const contextSummary = `Kimi combines Business Context, ${businessAttachments.length} business context document(s), website context, SEO content map, latest research, ${personas.length} persona profile(s), fresh news, and ${calendarItems.length} calendar item(s) across newsletters, blogs, and social posts.`;

	return {
		profile,
		quality,
		personas,
		latest_research: {
			id: latestResearch?.id || "",
			status: latestResearch?.status || "missing",
			sections: latestBrief?.sections ? Object.keys(latestBrief.sections).length : 0,
			brief: latestBrief,
		},
		newsletter_drafts: newsletterDrafts,
		calendar_items: calendarItems,
		fresh_news: freshNews,
		news_scan: newsScan,
		website_context: websiteContext,
		seo_content_map: seoContentMap,
		context_settings: contextSettings,
		calendar_counts: calendarCounts,
		context_summary: contextSummary,
		business_cards: [
			{ label: "Business", value: profile.business_name || "Not captured yet." },
			{ label: "Industry", value: profile.industry || "Not captured yet." },
			{ label: "Region", value: profile.target_region || "Not captured yet." },
			{ label: "Offer", value: shortText(profile.offer_summary || "Not captured yet.", 42) },
			{ label: "Market Position", value: shortText(profile.market_position || "Not captured yet.", 34) },
			{ label: "Target Segments", items: textToPoints(profile.target_segments).slice(0, 7) },
			{ label: "Qualification Rules", items: textToPoints(profile.qualification_rules).slice(0, 7) },
			{ label: "Brand Voice", value: shortText(profile.brand_voice || "Not captured yet.", 38) },
		],
		business_attachment_cards: businessAttachments.slice(0, 10).map((asset) => ({
			label: "Business Context File",
			title: asset.original_name || asset.filename,
			value: `${asset.mime_type} / ${Math.round(asset.size / 1024)} KB`,
			items: [
				mediaAssetTextExcerpt(asset, 360)
					? `Excerpt: ${shortText(mediaAssetTextExcerpt(asset, 360), 42)}`
					: "Stored as business context source; no text excerpt available.",
			],
		})),
		seo_cards: seoContentMap
			? [
					{ label: "SEO Map", value: seoContentMap.payload.summary },
					{ label: "Ready-To-Work Keywords", items: seoContentMap.payload.keywords.filter((keyword) => keyword.intent_stage === "ready_to_work").slice(0, 8).map((keyword) => `${keyword.phrase} (${keyword.transactional_intent_score})`) },
					{ label: "Blog Keyword Targets", items: seoContentMap.payload.keywords.filter((keyword) => keyword.content_type.toLowerCase().includes("blog")).slice(0, 8).map((keyword) => keyword.phrase) },
					{ label: "Topic Clusters", items: seoContentMap.payload.clusters.slice(0, 8).map((cluster) => cluster.label) },
				]
			: [],
		website_cards: websiteContext
			? [
					{ label: "Website", value: websiteContext.domain || websiteContext.start_url },
					{ label: "Brand Voice", value: shortText(websiteContext.brand_voice, 46) },
					{ label: "Narrative", value: shortText(websiteContext.brand_narrative, 46) },
					{ label: "Services", items: textToPoints(websiteContext.services).slice(0, 7) },
					{ label: "Content Themes", items: textToPoints(websiteContext.content_themes).slice(0, 7) },
					{ label: "Colors", items: websiteContext.colors.slice(0, 8) },
					{ label: "Fonts", items: websiteContext.fonts.slice(0, 8) },
					{ label: "CTAs", items: websiteContext.ctas.slice(0, 7) },
				]
			: [],
		research_cards: [
			{
				label: "Fresh News",
				items: freshNews.slice(0, 6).map((item) => `${item.title} (${item.source})`),
			},
			{ label: "Industry Summary", items: sectionItems(latestBrief, "industry-summary").slice(0, 6) },
			{ label: "Pains And Triggers", items: sectionItems(latestBrief, "pains-triggers").slice(0, 6) },
			{ label: "Competitor Observations", items: competitorItems(latestBrief).slice(0, 6) },
			{ label: "Market Gaps", items: sectionItems(latestBrief, "market-gaps").slice(0, 6) },
			{ label: "Content Angles", items: sectionItems(latestBrief, "messaging-angles").slice(0, 6) },
			{ label: "Risks And Assumptions", items: sectionItems(latestBrief, "risks-assumptions").slice(0, 6) },
		],
		persona_cards: personas.slice(0, 8).map((persona) => ({
			label: persona.name || "Untitled Persona",
			title: persona.role,
			items: [
				persona.pain_points ? `Pains: ${shortText(persona.pain_points, 18)}` : "",
				persona.goals ? `Goals: ${shortText(persona.goals, 18)}` : "",
				persona.decision_factors ? `Decision: ${shortText(persona.decision_factors, 18)}` : "",
				persona.success_definition ? `Success: ${shortText(persona.success_definition, 18)}` : "",
			].filter(Boolean),
		})),
		calendar_cards: calendarItems.slice(0, 8).map((item) => ({
			label: `${item.channel_label} / ${item.status_label}`,
			title: item.title,
			value: item.scheduled_at || "Not scheduled",
			items: [shortText(htmlToText(item.body), 24)],
		})),
	};
}

export function buildKimiWorkspaceContext(snapshot = buildKimiWorkspaceSnapshot()): string {
	const profile = snapshot.profile;
	const research = snapshot.latest_research.brief;
	const personaLines = snapshot.personas.slice(0, 4).map((persona) =>
		`${persona.name || "Persona"} (${persona.role || "role not set"}): pains=${shortText(persona.pain_points, 32)} goals=${shortText(persona.goals, 32)} decision=${shortText(persona.decision_factors, 32)}`,
	);
	const contentLines = snapshot.calendar_items.slice(0, 8).map((item) =>
		`${item.title} [${item.channel}/${item.status}/${item.scheduled_at || "unscheduled"}]: ${shortText(htmlToText(item.body), 42)}`,
	);
	const freshNewsLines = snapshot.fresh_news.slice(0, 8).map((item) =>
		`${item.title} [${item.source}/${item.published_at || "date unknown"}]${publicHttpUrl(item.url) ? ` ${item.url}` : ""}: ${shortText(item.summary || item.angle, 34)}`,
	);
	const website = snapshot.website_context;
	const websiteServices = website ? textToPoints(website.services).slice(0, 6) : [];
	const websiteThemes = website ? textToPoints(website.content_themes).slice(0, 6) : [];
	const websiteBlogPages = website
		? website.pages.filter((page) => page.page_type === "blog").slice(0, 12).map((page) => `${page.title || page.url}: ${page.url}`)
		: [];
	const seoMap = snapshot.seo_content_map;
	const seoReadyKeywords = seoMap?.payload.keywords
		.filter((keyword) => keyword.intent_stage === "ready_to_work")
		.slice(0, 10)
		.map((keyword) => `${keyword.phrase} (${keyword.transactional_intent_score})`) || [];
	const seoBlogKeywords = seoMap?.payload.keywords
		.filter((keyword) => keyword.content_type.toLowerCase().includes("blog"))
		.slice(0, 14)
		.map((keyword) => `${keyword.phrase} -> ${keyword.content_type}`) || [];
	const attachmentLines = snapshot.business_attachment_cards.slice(0, 8).map((card) =>
		`${card.title || card.label}: ${[card.value, ...(card.items || [])].filter(Boolean).join(" | ")}`,
	);
	const sourceReferenceLines = sourceReferencesForSnapshot(snapshot, 12);
	const priorityLine = ([
		"business_context",
		"website_context",
		"research_brief",
		"fresh_news",
		"personas",
	] as ContextSourceKey[])
		.map((key) => `${contextSourceLabel(key)} ${snapshot.context_settings[key]}`)
		.join(" | ");
	const lines = [
		"BDLP SOFTWARE CONTEXT",
		`Business name: ${profile.business_name || "Not set"}`,
		`Industry: ${profile.industry || "Not set"}`,
		`Region: ${profile.target_region || "Not set"}`,
		`Offer: ${cleanText(profile.offer_summary, 900)}`,
		`Positioning: ${cleanText(profile.market_position, 700)}`,
		`Differentiation: ${cleanText(profile.differentiation, 700)}`,
		`Business goals: ${cleanText(profile.business_goals, 700)}`,
		`Ideal customer profile: ${cleanText(profile.ideal_customer_profile, 900)}`,
		`Brand voice: ${cleanText(profile.brand_voice, 700)}`,
		`AI source priority weights: ${priorityLine}. Treat higher weights as stronger guidance when sources disagree. Human-approved Business Context should never be contradicted.`,
		`Context quality: ${snapshot.quality.score}% - ${snapshot.quality.level}`,
		snapshot.quality.score < 100
			? `Context completion warning: profile is not 100%. Best output requires completing Business Context first. Current gaps: ${snapshot.quality.gaps.slice(0, 5).join(" | ") || "No named gaps."}`
			: "Context completion: 100%.",
		snapshot.news_scan
			? `Fresh news scan: ${snapshot.news_scan.status}, ${snapshot.news_scan.items_found} item(s), ${snapshot.news_scan.completed_at || snapshot.news_scan.started_at}.`
			: "Fresh news scan: none yet.",
		freshNewsLines.length ? `Fresh news signals: ${freshNewsLines.join(" | ")}` : "Fresh news signals: none yet.",
		sourceReferenceLines.length
			? `Public source links available for generated citations: ${sourceReferenceLines.join(" | ")}`
			: "Public source links available for generated citations: none yet. Use internal context carefully and do not invent external citations.",
		website
			? `Business website context: ${website.domain}, ${website.pages_scanned} page(s), scanned ${website.completed_at}.`
			: "Business website context: Not scanned yet.",
		website ? `Website brand voice: ${cleanText(website.brand_voice, 700)}` : "",
		website ? `Website services: ${websiteServices.join(" | ") || "No explicit service list detected."}` : "",
		website ? `Website content themes: ${websiteThemes.join(" | ") || "No content themes detected."}` : "",
		website ? `Existing website blog/resource pages from scan: ${websiteBlogPages.length ? websiteBlogPages.join(" | ") : "None detected. Treat this as a content gap, not proof that blogs do not exist."}` : "",
		website ? `Website style guide: colors=${website.colors.slice(0, 8).join(", ") || "none"} fonts=${website.fonts.slice(0, 6).join(", ") || "none"}` : "",
		attachmentLines.length ? `Business context documents: ${attachmentLines.join(" || ")}` : "Business context documents: none attached yet.",
		seoMap ? `SEO content map: ${seoMap.payload.summary}` : "SEO content map: not generated yet.",
		seoReadyKeywords.length ? `SEO ready-to-work keywords: ${seoReadyKeywords.join(" | ")}` : "",
		seoBlogKeywords.length ? `SEO blog/content keywords to target: ${seoBlogKeywords.join(" | ")}` : "",
		research
			? `Latest research: ${[
					joinItems("Industry", sectionItems(research, "industry-summary"), 3),
					joinItems("Pains", sectionItems(research, "pains-triggers"), 3),
					joinItems("Gaps", sectionItems(research, "market-gaps"), 3),
					joinItems("Angles", sectionItems(research, "messaging-angles"), 3),
				]
					.filter(Boolean)
					.join("\n")}`
			: "Latest research: Not available yet.",
		personaLines.length ? `Saved personas: ${personaLines.join(" | ")}` : "Saved personas: None yet.",
		contentLines.length ? `Recent calendar items: ${contentLines.join(" | ")}` : "Recent calendar items: None yet.",
		"Available app areas: Business Context, Business Context Documents, Business Info Scraper, Industry News, Persona Builder, Website Context, SEO Content Map, AI Content Generator, Newsletter Builder, Content Calendar.",
	];

	return lines.join("\n");
}

function titleForKind(kind: KimiJobKind, input: KimiJobInput, profile: BusinessProfile): string {
	const campaign = oneLine(input.campaign, 80);
	const business = profile.business_name || "BDLP";
	const labels: Record<KimiJobKind, string> = {
		calendar_batch: "Calendar Draft Batch",
		chat: "Workspace Chat",
		newsletter_improvement: "Newsletter Improvement",
		campaign_brief: "Campaign Brief",
		persona_refinement: "Persona Refinement",
		research_summary: "Research Summary",
	};

	return `${business} ${labels[kind]}${campaign ? ` - ${campaign}` : ""}`;
}

export function createKimiJob(input: KimiJobInput = {}): KimiJob {
	const kind = normalizeKind(input.kind);
	const profile = getBusinessProfile();
	const settings = getKimiSettings();
	const id = randomUUID();
	const title = titleForKind(kind, input, profile);
	const model = kind === "chat" ? settings.fast_model : settings.model;

	openKimiDb().prepare(`
		INSERT INTO kimi_jobs (
			id,
			title,
			kind,
			status,
			progress,
			stage,
			provider,
			model,
			input,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, 'queued', 10, 'Queued', 'kimi', ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(id, title, kind, model, JSON.stringify(input));

	const job = getKimiJob(id);
	if (!job) throw new Error("Kimi job was not created.");
	return job;
}

export function getKimiJob(id: string): KimiJob | null {
	const row = openKimiDb().prepare("SELECT * FROM kimi_jobs WHERE id = ?").get(id) as KimiJobRow | undefined;
	return row ? jobFromRow(row) : null;
}

export function getLatestKimiJob(): KimiJob | null {
	const row = openKimiDb()
		.prepare("SELECT * FROM kimi_jobs ORDER BY datetime(created_at) DESC, rowid DESC LIMIT 1")
		.get() as KimiJobRow | undefined;
	return row ? jobFromRow(row) : null;
}

export function getKimiJobs(limit = 30): KimiJob[] {
	const rows = openKimiDb()
		.prepare("SELECT * FROM kimi_jobs ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as KimiJobRow[];

	return rows.map(jobFromRow);
}

export function getKimiArtifacts(limit = 30): KimiArtifact[] {
	const rows = openKimiDb()
		.prepare("SELECT * FROM kimi_artifacts ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as KimiArtifactRow[];

	return rows.map(artifactFromRow);
}

export function getKimiArtifactsForJob(jobId: string): KimiArtifact[] {
	const rows = openKimiDb()
		.prepare("SELECT * FROM kimi_artifacts WHERE job_id = ? ORDER BY datetime(created_at) ASC, rowid ASC")
		.all(jobId) as KimiArtifactRow[];

	return rows.map(artifactFromRow);
}

function updateKimiJob(
	id: string,
	values: Partial<Pick<KimiJob, "status" | "progress" | "stage" | "prompt" | "output" | "error" | "model" | "completed_at">>,
): KimiJob {
	const current = getKimiJob(id);
	if (!current) throw new Error("Kimi job not found.");

	const next = {
		status: values.status ?? current.status,
		progress: values.progress ?? current.progress,
		stage: values.stage ?? current.stage,
		prompt: values.prompt ?? current.prompt,
		output: values.output === undefined ? current.output : values.output,
		error: values.error ?? current.error,
		model: values.model ?? current.model,
		completed_at: values.completed_at === undefined ? current.completed_at : values.completed_at,
	};

	openKimiDb().prepare(`
		UPDATE kimi_jobs
		SET
			status = ?,
			progress = ?,
			stage = ?,
			model = ?,
			prompt = ?,
			output = ?,
			error = ?,
			completed_at = ?,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?
	`).run(
		next.status,
		next.progress,
		next.stage,
		next.model,
		next.prompt,
		next.output ? JSON.stringify(next.output) : null,
		next.error,
		next.completed_at,
		id,
	);

	const updated = getKimiJob(id);
	if (!updated) throw new Error("Kimi job not found after update.");
	return updated;
}

function saveArtifact(input: {
	job_id: string;
	type: KimiArtifactType;
	title: string;
	body: string;
	channel?: ContentChannel | "";
	status?: string;
	scheduled_at?: string;
	metadata?: JsonRecord;
}): KimiArtifact {
	const id = randomUUID();

	openKimiDb().prepare(`
		INSERT INTO kimi_artifacts (
			id,
			job_id,
			type,
			title,
			body,
			channel,
			status,
			scheduled_at,
			metadata,
			created_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(
		id,
		input.job_id,
		input.type,
		oneLine(input.title, 180) || "Kimi artifact",
		cleanText(input.body, 30000),
		input.channel || "",
		input.status || "",
		input.scheduled_at || "",
		JSON.stringify(input.metadata || {}),
	);

	const row = openKimiDb().prepare("SELECT * FROM kimi_artifacts WHERE id = ?").get(id) as KimiArtifactRow | undefined;
	if (!row) throw new Error("Kimi artifact could not be saved.");
	return artifactFromRow(row);
}

function contentRoleLabel(role: GeneratedItem["content_role"]): string {
	if (role === "marketing") return "marketing / offer-aware";
	if (role === "news") return "fresh-news / trend-aware";
	return "helpful / educational";
}

function contentPlanLines(input: KimiJobInput, slots: string[], snapshot: KimiWorkspaceSnapshot): string[] {
	const freshNews = usesFreshNews(input) ? snapshot.fresh_news : [];
	return slots.map((slot, index) => {
		const role = contentRoleForIndex(index, input, freshNews.length);
		const news = role === "news" && freshNews.length ? freshNews[index % freshNews.length] : null;
		const trendAngle = trendAngleForIndex(input, index);
		return `${index + 1}. ${slot} | ${contentRoleLabel(role)} | trend angle: ${trendAngleLabels[trendAngle]}${news ? ` | news: ${news.title}${publicHttpUrl(news.url) ? ` (${news.url})` : ""}` : ""}`;
	});
}

function buildGeneratorPrompt(job: KimiJob, snapshot: KimiWorkspaceSnapshot): string {
	const input = job.input;
	const kind = normalizeKind(input.kind || job.kind);
	const context = buildKimiWorkspaceContext(snapshot);
	const campaign = oneLine(input.campaign, 160) || "next useful campaign";
	const persona = selectedPersona(snapshot.personas, oneLine(input.persona_id, 80));
	const notes = cleanText(input.generation_notes, 1200) || "No extra direction supplied.";
	const humorLevel = normalizeHumorLevel(input.humor_level);
	const contentMix = normalizeContentMix(input.content_mix);
	const trendAngleSelection = trendAngleLabel(input.trend_angle);

	if (kind === "chat") {
		const history = Array.isArray(input.history)
			? input.history
					.slice(-6)
					.map((entry) => `${entry.role === "assistant" ? "Kimi" : "User"}: ${cleanText(entry.content, 650)}`)
					.join("\n")
			: "";
		return `You are Kimi inside the BDLP client software. Use the workspace context below to answer as a practical operator, strategist, and software guide.

Rules:
- Stay grounded in the provided BDLP context.
- If a fact is missing, say what needs to be captured and where in the app to capture it.
- Give clear next actions inside the software when useful.
- Do not invent metrics, case studies, published results, prices, or credentials.
- If you mention a news item, website page, article, blog, or social source and the context includes a URL, include the link.
- Avoid AI-sounding filler such as elevate, leverage, seamless, game changer, in today's world, or here's the thing.
- Keep the answer concise unless the user asks for detail.

${context}

Recent conversation:
${history || "No prior conversation in this job."}

Current user message:
${cleanText(input.message, 3000)}`;
	}

	if (kind === "calendar_batch") {
		const slots = buildScheduleSlots(input);
		const channels = normalizeChannels(input.channels);
		const channelLabels = channels.map((channel) => contentChannelProfiles[channel].label).join(", ");
		const channelIds = channels.join(", ");
		const planLines = contentPlanLines(input, slots, snapshot);
		const avoidLines = contentHistoryAvoidanceLines(loadContentUniquenessRecords(160), 22);
		return `You are Kimi inside BDLP. Generate ${slots.length} content draft(s) for each selected channel: ${channelLabels}.

${context}

Campaign theme: ${campaign}
Persona focus: ${persona ? `${persona.name} (${persona.role})` : "Best available persona"}
Content direction from user: ${notes}
Content mix: ${contentMix}
Trend angle selector: ${trendAngleSelection}. Use the selected angle for news/trend-led items; if auto-rotate, assign one of regulatory change, buyer behavior, competitor move, tech shift, seasonal demand, or industry debate to each item and save it in TREND_ANGLE.
Humor level: ${humorLevel}
Marketing cadence: every ${marketingEveryNth(input)}th scheduled post should be offer-aware or promotional. Think give, give, give, sell: the non-marketing posts should earn trust with useful education, fresh news, buyer psychology, or practical advice before any selling happens.
Schedule and role plan:
${planLines.join("\n")}

Recent content memory to avoid repeating:
${avoidLines.length ? avoidLines.join("\n") : "- No saved content history found yet."}

Rules:
- Newsletter drafts may be complete email-ready HTML.
- Newsletter drafts must include: a useful intro note, one industry/news signal when available, one practical tip/checklist, a human/professional review note, a referral/forwarding section, clear CTA, footer, and source/review notes.
- Blog drafts must be complete blog-post HTML with a clear H1, intro, scannable H2 sections, useful paragraphs, bullets where helpful, and a practical conclusion.
- Blog output from Kimi is treated as a seed only. The Astro backend will rebuild every blog through a structured editorial package with research pack, claim ledger, copy edit, SEO pass, and quality gate before saving.
- Blog titles must be human article titles based on the topic/search intent, not the campaign name, not the batch label, and not strings like "helpful post 3" or "offer post 4".
- Blog body must read like a public article for a real reader. Do not include internal approval instructions, "use this draft", saved research IDs, fake proof, or software workflow language in the article body. Keep internal approval/proof notes in metadata, but include public source links in a Sources section when source URLs are available.
- Every blog in a batch must have a distinct topic, distinct H1, distinct opening angle, and distinct section examples. Do not reuse the same article skeleton with only the title changed.
- Blog HTML must use portable template-friendly tags: h1, h2, h3, p, ul, li, blockquote, section, and a tags only for article content. Avoid inline styles inside the article body.
- Treat website-scanned blog/resource pages as the existing content library. Do not duplicate those exact articles; use them for internal-link ideas, gap analysis, tone, proof, and follow-up angles.
- Treat the SEO Content Map as future content generation guidance. For blog drafts, choose topics, search intent, keywords, title, slug, FAQ, internal-link suggestions, and CTA from the SEO map where it is relevant.
- Use source discipline: cite or mention only sources present in Business Context, Website Context, latest research, SEO map, or Fresh News. Do not invent expert quotes, statistics, third-party research, legal/medical claims, awards, or named opinions.
- Source links are part of the content deliverable. Every item must include SOURCE_REFERENCES. Use one line per source: Source title - https://example.com/article.
- If an item references Fresh News, link the article URL in SOURCE_REFERENCES and in the BODY where the channel allows. For X, include one source URL only when the post is news-led or source-specific and keep the whole post under 275 characters.
- If an item uses a website page, competitor page, blog/resource page, article, or social post from research, include the public URL. If there is no public URL, describe it as internal/saved context and do not pretend it is an external source.
- Blog and newsletter bodies should include a visible Sources section with clickable links when source URLs are available. Social posts should include a final source line when a public source shaped the post.
- Never use bdlp:// local fallback news URLs as public references. Treat them as internal research signals only.
- If a professional opinion is useful, add it as a human review note or quote placeholder that clearly requires approval by the business, not as a fake external quotation.
- Every item needs a human curiosity angle: a tension, mistake, trade-off, moment, or concrete example a real reader can recognize.
- Open with a scene, sharp observation, or uncomfortable buyer problem. Do not open with an announcement, broad trend claim, or generic advice.
- Reward attention with one memorable line, useful contrast, or specific example. If a sentence could fit any business, rewrite it.
- Social drafts must be text only.
- Platform-specific generation is mandatory. Do not reuse the same writing structure across channels.
- Uniqueness is mandatory. Do not repeat a previous title, hook, paragraph structure, CTA, proof angle, or post skeleton from the content memory. If the same topic appears again, choose a follow-up angle: objection, proof audit, risk check, comparison, implementation handoff, aftercare, mistake, or decision criteria.
- LinkedIn: useful, structured, professional, insight-led. Start with one sharp business observation, then short paragraphs, then bullets or a practical framework, then a specific low-pressure final line.
- X: short, sharp, one idea, no fluff. One post under 275 characters. No list unless it is a very short contrast.
- Threads: conversational, warmer, more natural. Sound like a useful person explaining the idea, with compact thought blocks and no corporate polish.
- Newsletter: relationship-building and useful. Open with a human note, explain why the idea matters now, give one practical move, and close with a clear but gentle next step.
- Blog: deeper, search-friendly, proof-based, and sectioned. It must read like a publishable article draft, not a long social post.
- Blog-first refinement pipeline is mandatory for blog items: Brief -> Outline -> Draft -> Evidence check -> Copywriting pass -> SEO pass -> Brand voice pass -> Readability pass -> Image prompt -> Final approval.
- For blog items, BLOG_BRIEF must define audience, search intent, core promise, proof needed, CTA, and claims to avoid.
- For blog items, BLOG_OUTLINE must include H1 plus at least 4 H2 sections. The BODY must follow that outline.
- For blog items, EVIDENCE_CHECK must state what is grounded in the supplied context, list source names/URLs when available, and state what should be verified before publishing. Never invent statistics, case studies, awards, expert quotes, or medical claims.
- For blog items, COPYWRITING_PASS must describe how the draft was made clearer, more persuasive, and less generic.
- For blog items, SEO_TITLE, META_DESCRIPTION, SLUG, NATURAL_KEYWORDS, FAQ_BLOCK, INTERNAL_LINK_SUGGESTIONS, and EXCERPT must be practical and search-friendly without keyword stuffing.
- For blog items, BRAND_VOICE_PASS must explain how the draft matches the saved business context and avoids hype.
- For blog items, READABILITY_PASS must confirm short paragraphs, plain language, scannable sections, bullet points where useful, and a clear next step. Internal review notes belong in metadata; public source links belong in the article Sources section.
- For blog items, FINAL_APPROVAL must be either "Ready for human approval after proof check" or "Needs human proof/context before publishing", with one short reason.
- For every item, WARNINGS must list claims, proof gaps, or platform risks that need human review. Write "None" only when there are no meaningful risks.
- For every item, PUBLISH_READINESS_SCORE must be a strict 0-100 score for how ready this is to approve.
- Do not generate image or video assets in this step. Astro will create GPT Image prompts later from the saved text drafts.
- Use a punchy, high-signal, short-line direct-response structure without copying any named creator's style.
- Organic social posts should have a strong hook, quick tension, practical insight, useful takeaway, and a soft human CTA when appropriate.
- Organic social posts should feel entertaining enough to finish: give the reader a small "that is true" moment, a quick smile, or a useful reframe without forcing a joke.
- Social hook line: first line only, 4 to 12 words, no label like "Hook:".
- Strong hook patterns: costly mistake, uncomfortable truth, buyer tension, overlooked lever, contrarian but useful observation.
- Avoid bland hooks and filler phrases like "Did you know", "Breaking news", "Are you ready", "In today's world", "Elevate your", "Unlock", "Transform your", "Let's grow together", or "Stay tuned".
- Avoid AI-tell words and phrases: elevate, leverage, seamless, invaluable, cultivate, fluff, game changer, secret weapon, here's the thing, hot this not that, and polished corporate filler.
- Write closer to how a sharp person would speak: shorter sentences, fewer adjectives, one concrete idea per paragraph, and no overexplaining.
- Use human texture: specific nouns, real workflow details, plain-spoken tension, and one clean image in the reader's mind.
- Before final output, mentally cut the padding by about 20 percent. If it would sound awkward in conversation, rewrite it.
- Social formatting: put every sentence or complete idea on its own line. Use blank lines between thought blocks.
- LinkedIn posts: use a strong first line, short spaced paragraphs, useful bullets when helpful, and a specific low-pressure final line.
- Threads posts: keep the voice conversational and compact, with 1-3 short lines per thought block.
- X posts: write one concise post under 275 characters unless the user explicitly asks for a thread.
- Use bullets when giving steps, mistakes, signs, or takeaways. Prefer "-" bullets over numbered lists unless order truly matters.
- Avoid dense paragraphs. If a line runs long, break it.
- Do not wrap the body in quotation marks.
- Never end social posts with a vague CTA. Make the last line specific, low-pressure, and relevant to the post.
- Smart humor is allowed when it clarifies the point. Avoid cringe, hype, and forced jokes.
- News-led posts must connect the news signal to the audience's decision, not merely summarize news.
- News/trend usage must be intentional. Label the angle in TREND_ANGLE as one of: regulatory_change, buyer_behavior, competitor_move, tech_shift, seasonal_demand, industry_debate.
- Helpful posts should teach one useful idea before asking for anything.
- Marketing posts should still deliver value first, then make one specific low-pressure offer.
- No emojis unless the brand voice explicitly asks for them.
- Stay focused on text. Image prompts will be produced separately in the content calendar.
- Do not invent case studies, prices, awards, credentials, or fake metrics.
- Vary the hooks and angles across the batch.
- If context quality is below 100%, stay conservative and do not overclaim. Use the missing context as an internal quality guardrail.
- Make each item useful enough for a human to approve or edit.
- Use only these lowercase channel IDs in CHANNEL: ${channelIds}.
- Use only these lowercase role IDs in ROLE: helpful, news, marketing.
- Return each item in this format exactly:
CHANNEL: ${channels[0] || "newsletter"}
TITLE: short title
ROLE: helpful
TREND_ANGLE: buyer_behavior
SOURCE: Research Brief, Website Context, Persona
SOURCE_REFERENCES: Source title - https://example.com/source
HOOK: 4 to 12 word first line
QUALITY_SCORE: 0-100 honest approval readiness score
WHY_IT_WORKS: one sentence explaining the buyer psychology, source grounding, or usefulness
PLATFORM_NOTES: one sentence explaining how this channel's format was applied
BLOG_BRIEF: for blog only; otherwise N/A
BLOG_OUTLINE: for blog only; otherwise N/A
EVIDENCE_CHECK: for blog only; otherwise N/A
COPYWRITING_PASS: for blog only; otherwise N/A
SEO_TITLE: for blog only; otherwise N/A
META_DESCRIPTION: for blog only; otherwise N/A
SLUG: for blog only; otherwise N/A
NATURAL_KEYWORDS: for blog only; otherwise N/A
FAQ_BLOCK: for blog only; otherwise N/A
INTERNAL_LINK_SUGGESTIONS: for blog only; otherwise N/A
EXCERPT: for blog only; otherwise N/A
BRAND_VOICE_PASS: for blog only; otherwise N/A
READABILITY_PASS: for blog only; otherwise N/A
FINAL_APPROVAL: for blog only; otherwise N/A
PUBLISH_READINESS_SCORE: 0-100 strict publish readiness score
WARNINGS: human review warnings, or None
BODY: final post, thread, newsletter HTML, or blog HTML
---`;
	}

	const targetDraft = oneLine(input.target_newsletter_id, 80) ? getNewsletterDraft(oneLine(input.target_newsletter_id, 80)) : getNewsletterDrafts(1)[0];
	const newsletterContext = targetDraft
		? `Target newsletter: ${targetDraft.title}\nStatus: ${targetDraft.status}\nSchedule: ${targetDraft.scheduled_at || "not scheduled"}\nBody text: ${shortText(htmlToText(targetDraft.body), 140)}`
		: "No saved newsletter draft selected.";

	const prompts: Record<Exclude<KimiJobKind, "calendar_batch" | "chat">, string> = {
		newsletter_improvement: `Review the selected newsletter and produce a practical improvement memo.

${context}

${newsletterContext}

Campaign theme: ${campaign}
User direction: ${notes}

Return:
1. What to keep
2. What to improve
3. Suggested subject line
4. Stronger opening
5. Calendar/approval recommendation`,
		campaign_brief: `Create a concise campaign brief grounded in this BDLP workspace.

${context}

Campaign theme: ${campaign}
Persona focus: ${persona ? `${persona.name} (${persona.role})` : "Best available persona"}
User direction: ${notes}

Return:
1. Campaign objective
2. Audience and buyer tension
3. Messaging angles
4. Content plan for newsletter and calendar
5. Approval risks and checks`,
		persona_refinement: `Recommend persona improvements for this BDLP workspace.

${context}

Persona focus: ${persona ? `${persona.name} (${persona.role})` : "All saved personas"}
User direction: ${notes}

Return:
1. Persona gaps
2. Stronger pains/goals/decision criteria
3. Content implications
4. What to edit in Persona Builder`,
		research_summary: `Summarize the latest research brief for action.

${context}

Campaign theme: ${campaign}
User direction: ${notes}

Return:
1. The most useful research signals
2. Market gaps
3. Content angles
4. Risks or assumptions
5. Next research step`,
	};

	return prompts[kind];
}

function effectiveGeneratorPrompt(job: KimiJob, snapshot: KimiWorkspaceSnapshot): string {
	const kind = normalizeKind(job.input.kind || job.kind);
	return applyPromptOverride(promptOverrideIdForKimiKind(kind), buildGeneratorPrompt(job, snapshot));
}

export function buildKimiPromptPreview(input: KimiJobInput = {}): {
	prompt_id: string;
	kind: KimiJobKind;
	system_base: string;
	system_effective: string;
	user_base: string;
	user_effective: string;
} {
	const snapshot = buildKimiWorkspaceSnapshot();
	const kind = normalizeKind(input.kind || "calendar_batch");
	const settings = getKimiSettings();
	const job: KimiJob = {
		id: "prompt-preview",
		title: "Prompt preview",
		kind,
		status: "queued",
		progress: 0,
		stage: "Preview",
		provider: "kimi",
		model: kind === "chat" ? settings.fast_model : settings.model,
		prompt: "",
		input: {
			channels: ["blog", "newsletter", "linkedin", "x", "threads"],
			count: 1,
			start_date: new Date().toISOString().slice(0, 10),
			duration_weeks: 2,
			posts_per_day: 1,
			post_time: "09:00",
			marketing_every_n: 4,
			content_mix: "balanced",
			humor_level: "medium",
			use_fresh_news: true,
			trend_angle: "auto",
			campaign: "Next useful marketing campaign",
			generation_notes: "Preview prompt for operator review. Replace this with the exact creative direction when running a real job.",
			message: "What should we create next?",
			...input,
			kind,
		},
		output: null,
		error: "",
		created_at: "",
		updated_at: "",
		completed_at: null,
	};
	const userBase = buildGeneratorPrompt(job, snapshot);
	const promptId = promptOverrideIdForKimiKind(kind);
	return {
		prompt_id: promptId,
		kind,
		system_base: kimiSystemPrompt(),
		system_effective: applyPromptOverride("kimi.system", kimiSystemPrompt()),
		user_base: userBase,
		user_effective: applyPromptOverride(promptId, userBase),
	};
}

function buildCampaignBrief(snapshot: KimiWorkspaceSnapshot, input: KimiJobInput): string {
	const profile = snapshot.profile;
	const persona = selectedPersona(snapshot.personas, oneLine(input.persona_id, 80));
	const campaign = oneLine(input.campaign, 120) || "next campaign";
	const angles = sectionItems(snapshot.latest_research.brief, "messaging-angles");
	const gaps = sectionItems(snapshot.latest_research.brief, "market-gaps");
	const pains = sectionItems(snapshot.latest_research.brief, "pains-triggers");

	return [
		`Campaign Brief: ${campaign}`,
		"",
		`Objective: Turn ${profile.offer_summary || "the current offer"} into a practical content sequence for ${profile.industry || "the market"}.`,
		`Audience: ${persona ? `${persona.name}, ${persona.role}` : textToPoints(profile.target_segments)[0] || "best-fit buyers"}.`,
		`Buyer tension: ${pains[0] || "The buyer needs clarity, proof, and a low-risk next step before they trust the offer."}`,
		"",
		"Messaging angles:",
		`- ${angles[0] || "Lead with one visible problem the buyer already recognizes."}`,
		`- ${angles[1] || "Use proof and process clarity before asking for action."}`,
		`- ${gaps[0] || "Show what competitors usually leave unclear, then make the next step easier."}`,
		"",
		"Content plan:",
		"- Newsletter: one useful market note with a plain next step.",
		"- Calendar: schedule review drafts first, approve only after tone and proof are checked.",
		"- Persona: use the saved persona objections as the checklist before publishing.",
		"",
		"Approval checks:",
		"- No invented metrics, credentials, or case studies.",
		"- Specific enough to feel grounded in the saved Business Context.",
		"- CTA matches the buyer stage and does not over-promise.",
	].join("\n");
}

function buildPersonaRefinement(snapshot: KimiWorkspaceSnapshot, input: KimiJobInput): string {
	const persona = selectedPersona(snapshot.personas, oneLine(input.persona_id, 80));
	const profile = snapshot.profile;
	const pains = sectionItems(snapshot.latest_research.brief, "pains-triggers");
	const risks = sectionItems(snapshot.latest_research.brief, "risks-assumptions");

	return [
		`Persona Refinement: ${persona?.name || "Best available persona"}`,
		"",
		`Context: ${profile.business_name || "The business"} serves ${profile.industry || "the selected industry"} in ${profile.target_region || "the target region"}.`,
		`Current role: ${persona?.role || "Not set yet"}.`,
		"",
		"Recommended edits:",
		`- Add a sharper trigger: ${pains[0] || "The buyer notices a trust, follow-up, or comparison gap."}`,
		`- Add a stronger objection: ${risks[0] || "They worry about wasted effort, weak proof, or reputation risk."}`,
		`- Add a success definition tied to the offer: ${shortText(profile.offer_summary || "clear improvement from first contact to conversion", 26)}.`,
		"",
		"Content implications:",
		"- Newsletter copy should answer one objection before the CTA.",
		"- Calendar drafts should use practical examples instead of broad claims.",
		"- Persona Builder should store the buyer's decision criteria as reusable bullets.",
	].join("\n");
}

function buildResearchSummary(snapshot: KimiWorkspaceSnapshot): string {
	const brief = snapshot.latest_research.brief;
	const industry = sectionItems(brief, "industry-summary");
	const gaps = sectionItems(brief, "market-gaps");
	const angles = sectionItems(brief, "messaging-angles");
	const risks = sectionItems(brief, "risks-assumptions");

	return [
		"Research Summary For Action",
		"",
		`Status: ${snapshot.latest_research.status}, ${snapshot.latest_research.sections} saved section(s).`,
		"",
		"Most useful signals:",
		`- ${industry[0] || "Run Business Info Scraper to create a stronger research brief."}`,
		`- ${gaps[0] || "Market gaps are not yet captured clearly."}`,
		`- ${angles[0] || "Content angles are not yet captured clearly."}`,
		"",
		"Risks and assumptions:",
		`- ${risks[0] || "Current facts should be validated before scaling content production."}`,
		"",
		"Next step: create or refresh one campaign brief, then schedule one newsletter draft for review in Content Calendar.",
	].join("\n");
}

function buildNewsletterImprovement(snapshot: KimiWorkspaceSnapshot, input: KimiJobInput): string {
	const selectedId = oneLine(input.target_newsletter_id, 80);
	const draft = selectedId ? getNewsletterDraft(selectedId) : snapshot.newsletter_drafts[0];
	const angles = sectionItems(snapshot.latest_research.brief, "messaging-angles");
	const proof = sectionItems(snapshot.latest_research.brief, "proof-and-objection-bank");

	if (!draft) {
		return [
			"Newsletter Improvement Memo",
			"",
			"No newsletter draft is saved yet. Use Newsletter Builder first, then return here for improvement notes.",
			"",
			"Suggested first draft structure:",
			"- One market observation.",
			"- One practical tip.",
			"- One proof-aware CTA.",
		].join("\n");
	}

	return [
		`Newsletter Improvement Memo: ${draft.title}`,
		"",
		"What to keep:",
		`- Keep the source stack: Business Context, Website Context, latest research, fresh news, and persona framing are already connected.`,
		"",
		"What to improve:",
		`- Opening angle: ${angles[0] || "Make the first paragraph name one specific buyer tension."}`,
		`- Proof point: ${proof[0] || "Add one proof or process detail before the CTA."}`,
		`- CTA: make the next step concrete and low-risk for ${snapshot.profile.target_region || "the service area"}.`,
		"",
		"Suggested subject line:",
		`- ${shortText(snapshot.profile.business_name || "Your business", 6)}: one trust signal to improve this month`,
		"",
		"Calendar recommendation:",
		`- Keep status as ${draft.status === "approved" ? "approved only if a human has reviewed the proof claims" : "review"} until the CTA and proof have been checked.`,
	].join("\n");
}

function buildChatReply(snapshot: KimiWorkspaceSnapshot, input: KimiJobInput): string {
	const message = cleanText(input.message, 1200);
	const lower = message.toLowerCase();
	const profile = snapshot.profile;
	const gaps = snapshot.quality.gaps.slice(0, 3);
	const angles = sectionItems(snapshot.latest_research.brief, "messaging-angles");
	const researchGaps = sectionItems(snapshot.latest_research.brief, "market-gaps");

	if (lower.includes("gap") || lower.includes("missing") || lower.includes("improve")) {
		return [
			"The biggest workspace gaps I see right now:",
			"",
			`1. ${gaps[0] || "Keep tightening the Business Context so every generated output has proof, ICP, and qualification rules to use."}`,
			`2. ${gaps[1] || researchGaps[0] || "Turn the latest research brief into clearer calendar-ready angles."}`,
			`3. ${gaps[2] || "Move approved calendar content into the n8n publishing handoff."}`,
			"",
			"Best next move: use AI Content Generator to create one campaign brief, then generate one newsletter calendar draft from it and approve only after checking proof and CTA clarity.",
		].join("\n");
	}

	if (lower.includes("newsletter")) {
		return buildNewsletterImprovement(snapshot, input);
	}

	if (lower.includes("angle") || lower.includes("content")) {
		return [
			"Five grounded content angles from the current Astro workspace:",
			"",
			`1. ${angles[0] || "Explain one buyer trust gap in plain language."}`,
			`2. ${angles[1] || "Show how the offer reduces decision risk before asking for a call."}`,
			`3. ${researchGaps[0] || "Compare the usual market confusion with a clearer process."}`,
			`4. Turn the persona's top objection into a short newsletter section.`,
			`5. Use the Content Calendar to test one useful idea before building a larger sequence.`,
		].join("\n");
	}

	return [
		"Strongest next move:",
		"",
		`Use the saved ${profile.business_name || "Business Context"} pipeline to generate one campaign brief, one newsletter draft, and one calendar approval pass.`,
		"",
		"Why: the app chain now has enough pieces to prove the core loop: Business Context, Research Brief, Personas, Newsletter Builder, Content Calendar, and Kimi artifacts.",
		"",
		"Do this next:",
		"1. Generate a campaign brief in AI Content Generator.",
		"2. Generate a newsletter calendar draft from that brief.",
		"3. Review and approve it in Content Calendar.",
		"4. Build n8n endpoints so approved items can be handed to automation.",
	].join("\n");
}

function newsletterHtml(title: string, body: string, snapshot: KimiWorkspaceSnapshot, sourceRefs: string[] = []): string {
	const color = /^#[0-9a-f]{6}$/i.test(snapshot.profile.brand_primary) ? snapshot.profile.brand_primary : "#179a55";
	const paragraphs = body
		.split(/\n{2,}/)
		.map((paragraph) => paragraph.trim())
		.filter(Boolean)
		.map((paragraph) => `<p>${escapeHtml(paragraph).replace(/\n/g, "<br>")}</p>`)
		.join("");
	const sources = sourceReferencesListHtml(sourceRefs, "newsletter-sources");

	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:24px;background:#eef3f1}.newsletter{font-family:Arial,sans-serif;line-height:1.55;color:#17262b;max-width:680px;margin:0 auto;background:#fff;border:1px solid #dfe8e3}.hero{padding:30px;background:#f8fbfa;border-bottom:1px solid #e1e8e4}.hero h1{margin:0 0 12px;color:#18324a;font-size:30px;line-height:1.1}.eyebrow{margin:0 0 8px;color:${color};font-size:12px;font-weight:700;text-transform:uppercase}.body{padding:26px 30px}.body p{font-size:15px;margin:0 0 14px}.newsletter-sources{margin:22px 0 6px;padding:16px;background:#fbfdfc;border:1px solid #e1e8e4}.newsletter-sources h2{font-size:16px;margin:0 0 8px;color:#18324a}.newsletter-sources ul{margin:0;padding-left:20px}.newsletter-sources li{font-size:13px;margin:6px 0}.newsletter-sources a{color:${color};font-weight:700}.cta{display:inline-block;margin-top:6px;padding:11px 16px;background:${color};color:#fff;text-decoration:none;font-weight:700}</style></head><body><div class="newsletter"><section class="hero"><p class="eyebrow">${escapeHtml(snapshot.profile.business_name || "Newsletter")}</p><h1>${escapeHtml(title)}</h1></section><section class="body">${paragraphs}${sources}<a class="cta" href="#">Book a short review</a></section></div></body></html>`;
}

function uniqueCleanLines(values: string[], limit = values.length): string[] {
	const seen = new Set<string>();
	const output: string[] = [];
	for (const value of values) {
		const clean = oneLine(value, 240).replace(/^[-*]\s+/, "");
		const key = clean.toLowerCase();
		if (!clean || seen.has(key)) continue;
		seen.add(key);
		output.push(clean);
		if (output.length >= limit) break;
	}
	return output;
}

function editorialProofChecks(editorial: BlogEditorialPackage, limit = 4): string[] {
	return uniqueCleanLines(
		[
			...(editorial.research_pack.proof_needed || []),
			...(editorial.pipeline.evidence_check.claim_ledger || [])
				.filter((claim) => claim.status !== "needs-proof")
				.map((claim) => claim.claim),
		],
		limit,
	);
}

function derivedTitleFromBlogPackage(editorial: BlogEditorialPackage, channel: ContentChannel, fallback: string, angle = ""): string {
	const suffix = angle ? ` - ${titleCaseSmart(angle)}` : "";
	if (channel === "newsletter") return oneLine(`A practical note: ${editorial.final.title}${suffix}`, 120);
	if (channel === "linkedin") return oneLine(`${editorial.final.title}: proof checks${suffix}`, 120);
	if (channel === "threads") return oneLine(`A practical thread on ${editorial.research_pack.topic}${suffix}`, 120);
	if (channel === "x") return oneLine(`${editorial.final.title}${suffix}`, 90);
	return oneLine(fallback || editorial.final.title, 120);
}

function newsletterPlainFromBlogPackage(editorial: BlogEditorialPackage, angle = ""): string {
	const pack = editorial.research_pack;
	const proofChecks = editorialProofChecks(editorial, 4);
	const cta = oneLine(editorial.pipeline.search_intent.cta || "Book a short review", 140);
	const angleLine = angle
		? `This note takes the ${angle.toLowerCase()} angle, so it focuses on a different practical decision rather than repeating the article word for word.`
		: "";
	return joinContentLines([
		`${pack.audience} usually do not need a louder pitch around ${pack.topic.toLowerCase()}. They need a clearer way to decide what is worth trusting.`,
		angleLine,
		`The useful question from this week's article is simple: what proof would make the next step feel lower risk?`,
		`The short version: ${pack.core_promise}`,
		proofChecks.length ? "Proof checks to keep close:" : "",
		...proofChecks.map((item) => `- ${item}`),
		"That is the standard for the content: say what can be supported, leave out what cannot, and keep the next step practical.",
		cta ? `A useful next step: ${cta}.` : "",
	]);
}

function socialPostFromBlogPackage(editorial: BlogEditorialPackage, channel: ContentChannel, angle = ""): string {
	const pack = editorial.research_pack;
	const proofChecks = editorialProofChecks(editorial, 3);
	const firstProof = proofChecks[0] || "name the proof before asking for trust";
	const cta = oneLine(editorial.pipeline.search_intent.cta || "review the proof before publishing", 120);
	const title = editorial.final.title;
	const angleLine = angle ? `This angle: ${angle}.` : "";
	const sourceRefs = splitSourceReferenceLines(editorial.final.source_references);
	const finish = (copy: string) => appendSocialSourceReference(formatSocialPostForChannel(copy, channel), channel, sourceRefs);

	if (channel === "x") {
		return finish(
			joinContentLines([
				`Before you publish a confident claim about ${pack.topic.toLowerCase()}, ask one thing:`,
				`What proof would make this lower risk for the buyer?`,
				angleLine,
				`Start with ${firstProof.toLowerCase()}.`,
			]),
		);
	}

	if (channel === "threads") {
		return finish(
			joinContentLines([
				`A practical way to think about ${pack.topic.toLowerCase()}:`,
				"",
				"Do not start with the pitch.",
				"Start with the decision the buyer is trying to make.",
				"",
				`The article's angle is: ${pack.core_promise}`,
				"",
				angleLine,
				"",
				"Before turning it into posts, check:",
				...proofChecks.map((item) => `- ${item}`),
				"",
				`Then make the next step small and specific: ${cta}.`,
			]),
		);
	}

	return finish(
		joinContentLines([
			title,
			"",
			`Most ${pack.audience} do not need another broad claim about ${pack.topic.toLowerCase()}.`,
			"They need a clearer proof trail.",
			"",
		`The article's point: ${pack.core_promise}`,
		"",
		angleLine,
		"",
		"Before asking someone to act, check:",
			...proofChecks.map((item) => `- ${item}`),
			"",
			"This keeps the copy more honest: no invented proof, no padded urgency, no generic promise.",
			"",
			`Useful next step: ${cta}.`,
		]),
	);
}

function uniquenessAngleForAttempt(channel: ContentChannel, attempt: number, report: ContentUniquenessReport | null): string {
	const blogAngles = [
		"buyer objection follow-up",
		"proof audit",
		"risk check",
		"comparison checklist",
		"implementation handoff",
		"aftercare and support",
		"mistake to avoid",
		"decision criteria",
	];
	const socialAngles = [
		"single buyer objection",
		"one proof check",
		"tiny process mistake",
		"before-and-after decision",
		"handoff lesson",
		"risk reducer",
		"specific next question",
		"counterintuitive takeaway",
	];
	const newsletterAngles = [
		"editor note",
		"proof checklist",
		"buyer question",
		"process review",
		"risk reducer",
		"decision memo",
		"what changed this week",
		"small practical next step",
	];
	const pool = channel === "blog" ? blogAngles : channel === "newsletter" ? newsletterAngles : socialAngles;
	return `${pool[Math.max(0, attempt - 1) % pool.length]}${attempt > pool.length ? ` ${attempt}` : ""}`.trim();
}

function uniquenessSourceLabel(channel: ContentChannel): string {
	if (channel === "blog") return "blog_draft_candidate";
	if (channel === "newsletter") return "newsletter_candidate";
	return "social_candidate";
}

function uniquenessRecordForCandidate(input: {
	id: string;
	channel: ContentChannel;
	title: string;
	body: string;
	status?: string;
}): ContentUniquenessRecord {
	return makeContentUniquenessRecord({
		id: input.id,
		source: "current_batch",
		channel: input.channel,
		title: input.title,
		body: input.body,
		status: input.status || "candidate",
		created_at: nowIso(),
	});
}

function standaloneTitleVariant(title: string, channel: ContentChannel, angle: string): string {
	const base = oneLine(title.split(":")[0] || title, channel === "x" ? 62 : 90) || contentChannelProfiles[channel].label;
	if (channel === "x") return oneLine(`${base}: ${titleCaseSmart(angle)}`, 90);
	if (channel === "newsletter") return oneLine(`${base}: ${titleCaseSmart(angle)} note`, 120);
	return oneLine(`${base}: ${titleCaseSmart(angle)}`, 120);
}

function standaloneNewsletterVariant(item: GeneratedItem, snapshot: KimiWorkspaceSnapshot, title: string, angle: string): string {
	const plain = htmlToText(item.body);
	const firstUseful = splitSentences(plain).find((sentence) => sentence.length > 45) || firstMeaningfulLine(plain) || item.hook || item.title;
	return newsletterHtml(title, joinContentLines([
		`Hi there,`,
		"",
		`This note takes the ${angle.toLowerCase()} angle.`,
		"",
		`The practical point: ${firstUseful}`,
		"",
		"Use it as a quick check:",
		"1. Name the specific buyer tension.",
		"2. Check what proof is actually available.",
		"3. Make the next step smaller and easier to judge.",
		"",
		"CTA: Start with a short review before turning this into a larger campaign or build.",
	]), snapshot, item.source_references || []);
}

function standaloneSocialVariant(item: GeneratedItem, channel: ContentChannel, angle: string): string {
	const plain = htmlToText(item.body);
	const firstUseful = splitSentences(plain).find((sentence) => sentence.length > 45) || firstMeaningfulLine(plain) || item.hook || item.title;
	const proofLine = /proof|evidence/i.test(firstUseful) ? firstUseful : `The useful check is proof: what can the buyer inspect before they trust the next step?`;
	return appendSocialSourceReference(formatSocialPostForChannel(joinContentLines([
		`${titleCaseSmart(angle)}: ${firstUseful}`,
		"",
		proofLine,
		"",
		"What changes the copy:",
		"- one specific problem",
		"- one proof check",
		"- one low-pressure next step",
		"",
		"That is enough for a useful post.",
	]), channel), channel, item.source_references || []);
}

function contentUniquenessMetadata(report: ContentUniquenessReport | null, attempts: number, angle: string): JsonRecord {
	if (!report) return {};
	return {
		uniqueness_status: report.verdict,
		uniqueness_score: Math.round(report.score * 100),
		uniqueness_checked_count: report.checked_count,
		uniqueness_fingerprint: report.fingerprint,
		uniqueness_attempts: attempts,
		uniqueness_angle: angle,
		uniqueness_note: uniquenessWarning(report),
		uniqueness_closest_match: report.closest_match
			? `${report.closest_match.source}/${report.closest_match.channel}: ${report.closest_match.title}`
			: "",
	};
}

function withUniquenessWarning(warnings: string[], report: ContentUniquenessReport | null): string[] {
	if (!report || report.is_unique) return warnings;
	return [...warnings, uniquenessWarning(report)];
}

function sourceRefsForClaimCheck(item: GeneratedItem, blogEditorial: BlogEditorialPackage | null): string[] {
	if (blogEditorial) return splitSourceReferenceLines(blogEditorial.final.source_references);
	return item.source_references || [];
}

function sourceClaimWarnings(result: SourceClaimCheckResult): string[] {
	return result.warnings.length ? result.warnings : [];
}

function buildUniqueBlogEditorial(input: {
	title: string;
	body: string;
	campaign?: unknown;
	content_role?: unknown;
	persona_id?: unknown;
	source_labels?: unknown;
	source_references?: unknown;
	index: number;
}, snapshot: KimiWorkspaceSnapshot, records: ContentUniquenessRecord[]): {
	editorial: BlogEditorialPackage;
	report: ContentUniquenessReport;
	attempts: number;
	angle: string;
} {
	let lastEditorial = buildBlogEditorialPackage(input, snapshot);
	let lastReport = compareContentUniqueness({
		source: uniquenessSourceLabel("blog"),
		channel: "blog",
		title: lastEditorial.final.title,
		body: lastEditorial.final.html,
		status: lastEditorial.final.status,
	}, records);
	let lastAngle = "";
	let attempts = 0;
	if (lastReport.is_unique) {
		return { editorial: lastEditorial, report: lastReport, attempts: 0, angle: "" };
	}

	for (let attempt = 1; attempt <= 8; attempt += 1) {
		attempts = attempt;
		const angle = uniquenessAngleForAttempt("blog", attempt, lastReport);
		const editorial = buildBlogEditorialPackage({
			...input,
			title: `${input.title}: ${angle}`,
			index: input.index + attempt,
			uniqueness_angle: angle,
		}, snapshot);
		const report = compareContentUniqueness({
			source: uniquenessSourceLabel("blog"),
			channel: "blog",
			title: editorial.final.title,
			body: editorial.final.html,
			status: editorial.final.status,
		}, records);
		lastEditorial = editorial;
		lastReport = report;
		lastAngle = angle;
		if (report.is_unique) break;
	}

	return { editorial: lastEditorial, report: lastReport, attempts, angle: lastAngle };
}

function ensureUniqueNonBlogDraft(input: {
	item: GeneratedItem;
	body: string;
	title: string;
	snapshot: KimiWorkspaceSnapshot;
	records: ContentUniquenessRecord[];
	derivedFromBlogEditorial: BlogEditorialPackage | null;
}): {
	body: string;
	title: string;
	report: ContentUniquenessReport;
	attempts: number;
	angle: string;
} {
	let body = input.body;
	let title = input.title;
	let report = compareContentUniqueness({
		source: uniquenessSourceLabel(input.item.channel),
		channel: input.item.channel,
		title,
		body,
		status: "candidate",
	}, input.records);
	let angle = "";
	let attempts = 0;
	if (report.is_unique) return { body, title, report, attempts: 0, angle };

	for (let attempt = 1; attempt <= 8; attempt += 1) {
		attempts = attempt;
		angle = uniquenessAngleForAttempt(input.item.channel, attempt, report);
		title = input.derivedFromBlogEditorial
			? derivedTitleFromBlogPackage(input.derivedFromBlogEditorial, input.item.channel, input.title, angle)
			: standaloneTitleVariant(input.title, input.item.channel, angle);
		body = input.derivedFromBlogEditorial
			? input.item.channel === "newsletter"
				? newsletterHtml(title, newsletterPlainFromBlogPackage(input.derivedFromBlogEditorial, angle), input.snapshot, splitSourceReferenceLines(input.derivedFromBlogEditorial.final.source_references))
				: socialPostFromBlogPackage(input.derivedFromBlogEditorial, input.item.channel, angle)
			: input.item.channel === "newsletter"
				? standaloneNewsletterVariant(input.item, input.snapshot, title, angle)
				: standaloneSocialVariant(input.item, input.item.channel, angle);
		report = compareContentUniqueness({
			source: uniquenessSourceLabel(input.item.channel),
			channel: input.item.channel,
			title,
			body,
			status: "candidate",
		}, input.records);
		if (report.is_unique) break;
	}

	return { body, title, report, attempts, angle };
}

function blogHtml(title: string, body: string, snapshot: KimiWorkspaceSnapshot): string {
	const color = /^#[0-9a-f]{6}$/i.test(snapshot.profile.brand_primary) ? snapshot.profile.brand_primary : "#179a55";
	const lines = formatSocialPostText(body).split(/\n+/).map((line) => line.trim()).filter(Boolean);
	const intro = lines.slice(0, 2).map((line) => `<p>${escapeHtml(line)}</p>`).join("");
	const bullets = lines
		.filter((line) => /^-\s+/.test(line))
		.slice(0, 6)
		.map((line) => `<li>${escapeHtml(line.replace(/^-\s+/, ""))}</li>`)
		.join("");
	const bodyParagraphs = lines
		.filter((line) => !/^-\s+/.test(line))
		.slice(2, 10)
		.map((line, index) => index === 1 ? `<h2>${escapeHtml(line)}</h2>` : `<p>${escapeHtml(line)}</p>`)
		.join("");
	const list = bullets ? `<h2>Practical takeaways</h2><ul>${bullets}</ul>` : "";

	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{margin:0;padding:28px;background:#f5f7f6;color:#17262b}.blog{max-width:780px;margin:0 auto;background:#fff;border:1px solid #dfe8e3;padding:42px;font-family:Arial,sans-serif;line-height:1.68}.eyebrow{margin:0 0 10px;color:${color};font-size:12px;font-weight:800;text-transform:uppercase}.blog h1{margin:0 0 18px;color:#18324a;font-size:40px;line-height:1.08}.blog h2{margin:30px 0 10px;color:#18324a;font-size:24px;line-height:1.2}.blog p,.blog li{font-size:17px}.blog p{margin:0 0 16px}.blog ul{padding-left:22px}.blog li{margin:8px 0}.cta{margin-top:28px;padding:18px;border-left:4px solid ${color};background:#f8fbfa}@media(max-width:720px){body{padding:0}.blog{border:0;padding:26px}.blog h1{font-size:31px}}</style></head><body><article class="blog"><p class="eyebrow">${escapeHtml(snapshot.profile.business_name || "Blog")}</p><h1>${escapeHtml(title)}</h1>${intro}${bodyParagraphs}${list}<section class="cta"><strong>Next step</strong><p>Use this as a review draft, then add any proof, examples, or links before publishing.</p></section></article></body></html>`;
}

function fieldOrBlank(value: unknown): string {
	const clean = cleanText(value, 2200);
	return /^n\/?a$/i.test(clean) ? "" : clean;
}

function slugify(value: string): string {
	return oneLine(value, 120)
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 78) || "blog-draft";
}

function blogWordCount(value: string): number {
	return htmlToText(value).split(/\s+/).filter(Boolean).length;
}

function blogHeadingCount(value: string): number {
	return (value.match(/<h2\b/gi) || []).length;
}

function needsBlogStructureRepair(value: string): boolean {
	const text = htmlToText(value);
	if (blogWordCount(value) < 650) return true;
	if (blogHeadingCount(value) < 4) return true;
	if (!/<h1\b/i.test(value)) return true;
	if (!/\b(conclusion|next step|what to do|practical|takeaway|faq)\b/i.test(text)) return true;
	return false;
}

function blogSectionFromContext(snapshot: KimiWorkspaceSnapshot, keys: string[], fallback: string): string {
	for (const key of keys) {
		const item = sectionItems(snapshot.latest_research.brief, key)[0];
		if (item) return item;
	}
	return fallback;
}

type BlogArticlePlan = {
	title: string;
	meta_description: string;
	slug: string;
	audience: string;
	search_intent: string;
	intro: string;
	why: string;
	problem: string;
	checks: string[];
	approach: string;
	proof: string;
	next_step: string;
	faq_question: string;
	faq_answer: string;
	keywords: string[];
};

function bedlampProofLine(snapshot: KimiWorkspaceSnapshot): string {
	return textToPoints(snapshot.profile.proof_assets)[0]
		|| textToPoints(snapshot.profile.differentiation)[0]
		|| "BedlampDM's developer-led process and approved project examples";
}

function blogArticlePlans(snapshot: KimiWorkspaceSnapshot): BlogArticlePlan[] {
	const proof = bedlampProofLine(snapshot);
	return [
		{
			title: "Shared Inbox Accountability: How to Stop Client Emails Falling Through the Cracks",
			meta_description: "A practical guide to shared inbox accountability, email ownership, and when a team needs a clearer mailbox workflow.",
			slug: "shared-inbox-accountability-client-emails",
			audience: "service teams, agencies, and small businesses managing client email across more than one person",
			search_intent: "The reader knows messages are being missed and wants to understand whether a shared inbox tool or workflow redesign is the next sensible step.",
			intro: "A shared inbox usually starts as a simple convenience. Then the team grows, more people reply, more client requests arrive, and suddenly nobody is completely sure who owns the next action.",
			why: "The risk is not only a missed email. It is the slow build-up of uncertainty: duplicated replies, delayed follow-ups, managers asking for updates manually, and clients feeling as if the business is less organized than it really is.",
			problem: "If a mailbox has no clear owner, no status, and no visible handoff, the team is relying on memory instead of a system. That works until volume, absence, or urgency exposes the gap.",
			checks: [
				"Can every important message be assigned to one responsible person?",
				"Can a manager see what is new, waiting, in progress, and closed without asking the team?",
				"Can the business report on response patterns without rebuilding the story from spreadsheets?",
				"Can the workflow handle multiple mailboxes, roles, and permissions without becoming a heavy enterprise helpdesk?",
			],
			approach: "BedlampDM should frame BDLP Desk around ownership first, features second. The strongest article explains the operational pain, then shows how assignment, status tracking, role control, and reporting create a calmer workflow.",
			proof,
			next_step: "Map one busy mailbox for a week: who opens messages, who owns replies, where handoffs happen, and which messages wait too long. That map will show whether the team needs a tool, a process change, or both.",
			faq_question: "When does a business need shared inbox accountability software?",
			faq_answer: "When more than one person handles client or support email and the team can no longer see ownership, status, workload, or response patterns clearly.",
			keywords: ["shared inbox", "email", "mailbox", "BDLP Desk", "client messages", "team inbox"],
		},
		{
			title: "Custom WordPress Development: When Another Plugin Is No Longer Enough",
			meta_description: "How to decide when a WordPress site needs custom development instead of another plugin, template, or workaround.",
			slug: "custom-wordpress-development-plugin-not-enough",
			audience: "business owners and agencies working with WordPress sites that have become slow, fragile, or difficult to extend",
			search_intent: "The reader is comparing plugins, templates, and custom development because the current WordPress setup is no longer solving the real problem.",
			intro: "Adding another plugin can feel like the quickest way to move forward. Sometimes it is. But when the site already carries too many workarounds, one more plugin can make the system harder to trust.",
			why: "A WordPress decision becomes a business decision when performance, maintenance, security, and user experience start depending on a stack nobody wants to touch.",
			problem: "The issue is rarely WordPress itself. The issue is an unclear requirement being patched with generic tools until the site behaves like a collection of compromises.",
			checks: [
				"Is the feature central to how the business works or just a nice-to-have?",
				"Will an off-the-shelf plugin add more settings, scripts, or security surface than the feature is worth?",
				"Can the current team maintain the solution after launch?",
				"Does the feature need to connect to a workflow, dashboard, permission model, or client process?",
			],
			approach: "BedlampDM can explain custom development as a control decision, not a luxury. The article should show when a tailored plugin, lean theme, or custom workflow reduces long-term complexity.",
			proof,
			next_step: "Write the requirement in plain language before choosing a plugin: who uses it, what it must do, what data it touches, and what would break if it fails.",
			faq_question: "Is custom WordPress development always better than using plugins?",
			faq_answer: "No. A good plugin is often the right answer. Custom development makes sense when the requirement is important, specific, workflow-led, or risky to solve with generic tools.",
			keywords: ["WordPress", "plugin", "custom web development", "custom development", "theme", "template", "website"],
		},
		{
			title: "WordPress Security Maintenance: What Small Businesses Should Check First",
			meta_description: "A practical WordPress security checklist for small businesses that want fewer plugin, access, and maintenance risks.",
			slug: "wordpress-security-maintenance-checklist",
			audience: "small businesses and agencies responsible for WordPress websites, client data, and uptime",
			search_intent: "The reader is worried about website risk and wants a practical first-pass checklist before commissioning deeper security work.",
			intro: "WordPress security does not become urgent on a tidy schedule. It becomes urgent when a plugin vulnerability, strange login activity, broken update, or client concern forces the business to look closer.",
			why: "Security content often leans too hard on fear. A better article should make the first checks understandable: access, updates, backups, hosting, monitoring, and what needs expert review.",
			problem: "Many businesses do not have a single owner for website security. Updates happen when someone remembers, admin accounts accumulate, and backups are assumed rather than tested.",
			checks: [
				"Who has admin access, and does every user still need it?",
				"Are plugins, themes, and WordPress core current on a tested update path?",
				"Are backups automatic, restorable, and stored away from the live site?",
				"Is there monitoring for downtime, malware, suspicious logins, or vulnerable plugins?",
			],
			approach: "BedlampDM should translate security into operational confidence. The article can connect audits, updates, permissions, monitoring, and maintenance to business risk without promising impossible protection.",
			proof,
			next_step: "Start with an access and update review. It is small enough to complete quickly and usually reveals whether deeper security work is needed.",
			faq_question: "Can WordPress security be guaranteed?",
			faq_answer: "No responsible provider should guarantee perfect security. The goal is to reduce risk, improve visibility, patch known issues, and respond quickly when something changes.",
			keywords: ["security", "vulnerability", "Wordfence", "firewall", "MFA", "backup", "malware"],
		},
		{
			title: "White-Label WordPress Support: How Agencies Can Add Technical Capacity Without Losing Control",
			meta_description: "How agencies can use white-label WordPress development support while protecting client trust, scope, and delivery quality.",
			slug: "white-label-wordpress-support-agencies",
			audience: "agency owners and project leads who need dependable WordPress capacity for client work",
			search_intent: "The reader needs extra technical delivery capacity but does not want to risk client relationships or quality control.",
			intro: "Agencies often reach for white-label support when client requests become more technical than the internal team can comfortably absorb.",
			why: "The opportunity is attractive, but the risk is real. A weak partner can create scope confusion, hidden maintenance problems, or awkward client communication.",
			problem: "The agency does not only need a developer. It needs a delivery partner who understands discretion, documentation, estimates, QA, and the agency's promise to the client.",
			checks: [
				"Can the partner work inside the agency's communication and approval process?",
				"Are scope, access, environments, and handoff expectations clear before work starts?",
				"Will the code or configuration be understandable after launch?",
				"Can the partner explain technical trade-offs without confusing the client-facing team?",
			],
			approach: "BedlampDM should position agency support as controlled capacity: technical depth, clean handoffs, performance awareness, and enough process to protect the relationship.",
			proof,
			next_step: "Choose one contained technical task first. Use it to test communication, estimate quality, handoff notes, and whether the partner reduces pressure instead of adding management work.",
			faq_question: "What should agencies check before using a white-label WordPress partner?",
			faq_answer: "Check communication rules, access control, scope, QA, documentation, confidentiality, and whether the partner can work within the agency's delivery standards.",
			keywords: ["agency", "white-label", "outsourcing", "client work", "WordPress support"],
		},
		{
			title: "Website Performance: What a Slow WordPress Site Is Really Costing You",
			meta_description: "A practical look at WordPress speed, Core Web Vitals, plugin bloat, and how slow sites affect trust and enquiries.",
			slug: "slow-wordpress-site-performance-cost",
			audience: "business owners, marketers, and agencies responsible for WordPress performance and enquiry quality",
			search_intent: "The reader suspects the website is too slow and wants to understand what to fix before rebuilding or buying more traffic.",
			intro: "A slow website rarely announces itself as a single dramatic failure. It shows up as friction: pages feel heavy, forms get ignored, updates become risky, and buyers lose patience.",
			why: "Performance affects more than scores. It shapes trust, search visibility, conversion paths, and the team's confidence to keep improving the site.",
			problem: "Slow WordPress sites often come from accumulated decisions: oversized media, too many plugins, heavy themes, tracking scripts, weak hosting, and pages built without a performance budget.",
			checks: [
				"Which templates or pages carry the most scripts and layout weight?",
				"Are images sized and compressed for the real layout?",
				"Which plugins add front-end code, and are all of them still needed?",
				"Does the site pass the practical user test: can a buyer understand the offer quickly on mobile?",
			],
			approach: "BedlampDM can connect performance work to maintainable WordPress architecture: lean themes, fewer unnecessary dependencies, better page structure, and a clear plan for what to measure.",
			proof,
			next_step: "Run a small performance review before a redesign. Identify the worst page, the heaviest assets, and the plugins that affect the buyer journey.",
			faq_question: "Should a slow WordPress site be rebuilt?",
			faq_answer: "Not always. Some sites need targeted cleanup, hosting changes, or theme improvements. A rebuild makes sense when the structure itself blocks performance and maintainability.",
			keywords: ["performance", "Core Web Vitals", "slow", "speed", "theme", "BDLP Theme"],
		},
		{
			title: "Business Automation: What to Map Before You Buy Another Tool",
			meta_description: "How to map a business workflow before investing in automation, AI workflows, dashboards, or new software subscriptions.",
			slug: "business-automation-workflow-map-before-tools",
			audience: "operations leads and business owners exploring automation, dashboards, AI workflows, or custom software",
			search_intent: "The reader wants automation but needs to understand the workflow before choosing a tool or commissioning custom development.",
			intro: "Automation works best when the process is already understood. If the workflow is unclear, a new tool often just moves confusion into a nicer interface.",
			why: "The best automation opportunities are usually hidden in repeated handoffs, status checks, manual copying, missed follow-ups, and reports that take too long to assemble.",
			problem: "Many teams start with software selection before process clarity. That makes it harder to know what should be automated, what should stay human, and what data needs to move.",
			checks: [
				"What starts the workflow, and what counts as done?",
				"Who owns each step, approval, exception, and handoff?",
				"Which information is copied, retyped, exported, or chased manually?",
				"Which decisions need human judgment, and which steps are repeatable enough to automate?",
			],
			approach: "BedlampDM should explain automation as workflow design first and software second. That opens the door to dashboards, integrations, AI workflows, and custom systems that solve the right problem.",
			proof,
			next_step: "Map one process on a single page: trigger, owner, data, handoff, exception, and outcome. The map will show whether automation is worth building.",
			faq_question: "Where should a business start with automation?",
			faq_answer: "Start with one repeated workflow that wastes time or creates risk. Map it clearly before choosing software, AI, or custom development.",
			keywords: ["automation", "AI workflow", "workflow map", "dashboard", "software subscription", "manual process"],
		},
	];
}

function isBadBlogTitle(value: string): boolean {
	const title = oneLine(value, 180);
	return !title
		|| title.length > 95
		|| /\b(research-heavy evaluator|make the first post|newsletter useful|open with the specific|comparison language carefully|referencing a visi)\b/i.test(title)
		|| /\bwhat\s+.+\s+should know about\s+make\b/i.test(title)
		|| isPlaceholderGeneratedTitle(title);
}

function publicBlogHasInternalNotes(value: string): boolean {
	const text = htmlToText(value);
	return /\b(Sources and review notes|Saved research brief|human proof pass|should verify the claims|before this article goes live|Verify any claims, proof points, medical statements|Economic buyer:|Known assumption:|Use these references|approval pass|use this draft)\b/i.test(text);
}

function shouldRebuildBlogHtml(title: string, body: string): boolean {
	const text = htmlToText(body);
	return needsBlogStructureRepair(body)
		|| isBadBlogTitle(title)
		|| publicBlogHasInternalNotes(body)
		|| /\bMost\s+Research-Heavy Evaluator buyers\b/i.test(text)
		|| /\bBedlampDM\s+.+\s+Most\s+.+\s+buyers do not need more noise\b/i.test(text)
		|| /\bfocused on .+\.\./i.test(text);
}

function selectBlogArticlePlan(input: {
	title: string;
	body: string;
	snapshot: KimiWorkspaceSnapshot;
	index?: number;
}): BlogArticlePlan {
	const plans = blogArticlePlans(input.snapshot);
	const fallback = plans[Math.abs(input.index || 0) % plans.length] || plans[0];
	if (isBadBlogTitle(input.title)) return fallback;
	const titleHaystack = input.title.toLowerCase();
	const titleMatch = plans.find((plan) => plan.keywords.some((keyword) => titleHaystack.includes(keyword.toLowerCase())));
	if (titleMatch) return titleMatch;
	const haystack = `${input.title}\n${htmlToText(input.body)}`.toLowerCase();
	return plans.find((plan) => plan.keywords.some((keyword) => haystack.includes(keyword.toLowerCase()))) || fallback;
}

function naturalKeywordsForBlog(title: string, snapshot: KimiWorkspaceSnapshot): string {
	const profile = snapshot.profile;
	const seoKeywords = snapshot.seo_content_map?.payload.keywords
		.filter((keyword) => keyword.content_type.toLowerCase().includes("blog") || keyword.intent_stage !== "ready_to_work")
		.slice(0, 12)
		.map((keyword) => keyword.phrase) || [];
	const raw = [
		title,
		profile.industry,
		profile.offer_summary,
		profile.target_segments,
		profile.key_services,
		profile.target_region,
		...seoKeywords,
		...sectionItems(snapshot.latest_research.brief, "messaging-angles").slice(0, 3),
	]
		.join(" ")
		.toLowerCase()
		.replace(/[^a-z0-9\s-]/g, " ");
	const stop = new Set(["the", "and", "for", "with", "that", "this", "from", "your", "into", "their", "about", "before", "after"]);
	const keywords = [...new Set(raw.split(/\s+/).filter((word) => word.length > 3 && !stop.has(word)))]
		.slice(0, 10);
	return keywords.join(", ");
}

function excerptFromBlog(body: string, fallback: string): string {
	const text = htmlToText(body);
	const sentences = splitSentences(text).filter((line) => line.length > 40);
	return oneLine(sentences[0] || text || fallback, 220);
}

function faqBlockForBlog(title: string, snapshot: KimiWorkspaceSnapshot): string {
	const profile = snapshot.profile;
	const audience = textToPoints(profile.target_segments)[0] || "the reader";
	return [
		`Q: Who is this article for?`,
		`A: It is for ${audience} who need a clearer way to evaluate ${title.toLowerCase()} before taking the next step.`,
		"",
		`Q: What should be checked before publishing?`,
		`A: Check the service fit, proof, scope, access needs, and any technical claim against the approved BedlampDM context before publishing.`,
	].join("\n");
}

function internalLinkSuggestions(snapshot: KimiWorkspaceSnapshot): string {
	const services = textToPoints(snapshot.website_context?.services || snapshot.profile.key_services || "").slice(0, 3);
	const ctas = textToPoints(snapshot.website_context?.primary_ctas || "").slice(0, 2);
	const existingBlogs = snapshot.website_context?.pages
		.filter((page) => page.page_type === "blog")
		.slice(0, 3)
		.map((page) => `Existing blog/resource: ${page.title || page.url} (${page.url})`) || [];
	const seoPages = snapshot.seo_content_map?.payload.keywords
		.filter((keyword) => keyword.intent_stage === "ready_to_work" || keyword.intent_stage === "comparing")
		.slice(0, 3)
		.map((keyword) => `Planned SEO page: ${keyword.recommended_page} for "${keyword.phrase}"`) || [];
	const suggestions = [
		services[0] ? `Service page: ${services[0]}` : "Service page related to the article topic.",
		services[1] ? `Supporting service page: ${services[1]}` : "About or process page that explains how the business works.",
		ctas[0] ? `CTA page: ${ctas[0]}` : "Contact or booking page for the low-pressure next step.",
		...existingBlogs,
		...seoPages,
	];
	return suggestions.join("\n");
}

function blogSourceReferences(snapshot: KimiWorkspaceSnapshot): string[] {
	const websiteSources = snapshot.website_context?.pages
		.slice(0, 5)
		.map((page) => {
			const label = page.page_type === "blog" ? "Existing website article" : "Website page";
			return `${label}: ${page.title || page.url}${page.url ? ` - ${page.url}` : ""}`;
		}) || [];
	const newsSources = snapshot.fresh_news
		.filter((news) => news.url && news.source !== "local research fallback")
		.slice(0, 4)
		.map((news) => `Industry news: ${news.title} - ${news.source || "source"} - ${news.url}`);
	const researchSources = snapshot.latest_research.brief
		? [`Saved research brief: ${snapshot.latest_research.id || "latest research"} (${snapshot.latest_research.sections} section${snapshot.latest_research.sections === 1 ? "" : "s"})`]
		: [];
	return [...researchSources, ...websiteSources, ...newsSources].slice(0, 8);
}

function blogWarnings(item: GeneratedItem, body: string, snapshot: KimiWorkspaceSnapshot): string[] {
	const text = htmlToText(body);
	const warnings: string[] = [];
	if (/\b\d+%|\b\d+x\b|\b(number one|best|guaranteed|proven results|instant|risk-free)\b/i.test(text)) {
		warnings.push("Verify statistics, rankings, guarantees, and strong result claims before publishing.");
	}
	if (/\b(cure|guarantee|diagnose|treatment outcome|painless|permanent|always|never)\b/i.test(text)) {
		warnings.push("Check medical or outcome-sensitive wording with a qualified human reviewer.");
	}
	if (/\b(amazing|world-class|revolutionary|game-changing|best-in-class|unmatched)\b/i.test(text)) {
		warnings.push("Reduce vague hype language unless it is backed by approved proof.");
	}
	if (blogWordCount(body) < 700) warnings.push("Blog is short for a search-led article; consider adding a concrete example or proof section.");
	if (blogHeadingCount(body) < 4) warnings.push("Blog needs more scannable H2 sections before publishing.");
	if (!snapshot.profile.proof_assets && !snapshot.profile.differentiation) warnings.push("Business proof assets are thin; add human proof before publishing.");
	if (fieldOrBlank(item.warnings) && !/^none$/i.test(fieldOrBlank(item.warnings))) warnings.push(fieldOrBlank(item.warnings));
	return [...new Set(warnings)];
}

function publishReadinessScoreForItem(item: GeneratedItem, body: string, warnings: string[]): number {
	let score = item.publish_readiness_score || qualityScoreForItem({ ...item, body });
	if (item.channel === "blog") {
		if (blogWordCount(body) >= 800) score += 5;
		if (blogHeadingCount(body) >= 5) score += 5;
		if (item.seo_title || item.meta_description || item.slug) score += 4;
		if (warnings.length) score -= Math.min(24, warnings.length * 8);
	} else {
		if (isWeakSocialBody(body)) score -= 15;
		if (warnings.length) score -= Math.min(18, warnings.length * 6);
	}
	return Math.max(0, Math.min(98, score));
}

function buildRefinedBlogHtml(input: {
	title: string;
	body: string;
	snapshot: KimiWorkspaceSnapshot;
	seoTitle: string;
	metaDescription: string;
	index?: number;
}): string {
	const { title, body, snapshot, seoTitle, metaDescription, index } = input;
	const color = /^#[0-9a-f]{6}$/i.test(snapshot.profile.brand_primary) ? snapshot.profile.brand_primary : "#179a55";
	const profile = snapshot.profile;
	const business = profile.business_name || "the business";
	const plan = selectBlogArticlePlan({ title, body, snapshot, index });
	const finalTitle = plan.title;
	const finalSeoTitle = oneLine(seoTitle && !isBadBlogTitle(seoTitle) ? seoTitle : `${finalTitle} | ${business}`, 68);
	const finalMetaDescription = oneLine(metaDescription || plan.meta_description, 155);
	const p = (value: string) => `<p>${escapeHtml(value)}</p>`;
	const li = (value: string) => `<li>${escapeHtml(value)}</li>`;
	const relatedPages = (snapshot.website_context?.pages || [])
		.filter((page) => page.page_type === "service" || page.page_type === "home")
		.slice(0, 2);
	const sections = [
		`<p class="eyebrow">${escapeHtml(business)}</p>`,
		`<h1>${escapeHtml(finalTitle)}</h1>`,
		p(plan.intro),
		p(`For ${plan.audience}, the useful question is not "can we add more technology?" It is "what needs to become clearer, safer, faster, or easier to manage?"`),
		"<h2>Why this matters</h2>",
		p(plan.why),
		p(`This is where ${business} can be useful: by turning a technical decision into a practical business conversation with clear trade-offs, proof, and a sensible next step.`),
		"<h2>The real problem to solve</h2>",
		p(plan.problem),
		p(`A good article should help the reader name that problem before it asks them to book a call. That makes the content more helpful, and it also attracts a better-fit enquiry.`),
		"<h2>What to check first</h2>",
		`<ul>${plan.checks.map(li).join("")}</ul>`,
		"<h2>How BedlampDM should approach it</h2>",
		p(plan.approach),
		p(`The point is not to make the offer sound bigger. The point is to show how the right system reduces friction, risk, and guesswork.`),
		"<h2>Proof and trust signals</h2>",
		p(`The article can lean on this approved proof point: ${plan.proof}. Keep the claim modest and connect it to process, experience, or product evidence rather than promising a result the page cannot prove.`),
		relatedPages.length
			? `<ul>${relatedPages.map((page) => `<li>${escapeHtml(page.title || page.url)}${page.url ? `: <a href="${escapeHtml(page.url)}">${escapeHtml(page.url)}</a>` : ""}</li>`).join("")}</ul>`
			: "",
		"<h2>Practical next step</h2>",
		p(plan.next_step),
		"<h2>FAQ</h2>",
		`<h3>${escapeHtml(plan.faq_question)}</h3>`,
		p(plan.faq_answer),
		`<h3>What should be checked before this goes live?</h3>`,
		p(`Check any service claims, screenshots, pricing, examples, and technical statements against the approved ${business} context. Keep source notes in the editorial fields, not in the public article body.`),
		`<section class="cta"><strong>Next step</strong>${p(`Start with a focused review of the current workflow, website, or technical risk. A small diagnosis is usually more useful than buying another tool blindly.`)}</section>`,
	];

	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(finalSeoTitle)}</title><meta name="description" content="${escapeHtml(finalMetaDescription)}"><style>body{margin:0;padding:28px;background:#f5f7f6;color:#17262b}.blog{max-width:820px;margin:0 auto;background:#fff;border:1px solid #dfe8e3;padding:42px;font-family:Arial,sans-serif;line-height:1.68}.eyebrow{margin:0 0 10px;color:${color};font-size:12px;font-weight:800;text-transform:uppercase}.blog h1{margin:0 0 18px;color:#18324a;font-size:40px;line-height:1.08}.blog h2{margin:34px 0 10px;color:#18324a;font-size:24px;line-height:1.22}.blog h3{margin:22px 0 8px;color:#18324a;font-size:19px}.blog p,.blog li{font-size:17px}.blog p{margin:0 0 16px}.blog ul{padding-left:22px;margin:0 0 18px}.blog li{margin:8px 0}.blog a{color:${color};font-weight:700}.cta{margin-top:30px;padding:18px;border-left:4px solid ${color};background:#f8fbfa}@media(max-width:720px){body{padding:0}.blog{border:0;padding:26px}.blog h1{font-size:31px}}</style></head><body><article class="blog">${sections.filter(Boolean).join("")}</article></body></html>`;
}

function buildBlogRefinementPackage(item: GeneratedItem, body: string, snapshot: KimiWorkspaceSnapshot, index = 0): { body: string; metadata: JsonRecord } {
	const profile = snapshot.profile;
	const business = profile.business_name || "the business";
	const plan = selectBlogArticlePlan({ title: item.title, body, snapshot, index });
	const rebuildBody = shouldRebuildBlogHtml(item.title, body);
	const title = rebuildBody || isBadBlogTitle(item.title) ? plan.title : item.title;
	const audience = plan.audience || textToPoints(profile.target_segments)[0] || profile.ideal_customer_profile || "the best-fit buyer";
	const searchIntent = plan.search_intent || `Learn whether ${title.toLowerCase()} matters, what to check, and what next step is low risk.`;
	const commercialAngle = plan.approach || profile.offer_summary || "turn the topic into a low-risk, useful next step";
	const proofNeeded = profile.proof_assets || profile.differentiation || "approved business proof, examples, process details, or links should be added before publishing.";
	const claimGuard = "Do not invent statistics, rankings, awards, security guarantees, pricing, or case studies.";
	const seoTitle = !rebuildBody && !isBadBlogTitle(fieldOrBlank(item.seo_title)) && fieldOrBlank(item.seo_title)
		? oneLine(fieldOrBlank(item.seo_title), 68)
		: oneLine(`${title} | ${business}`, 68);
	const metaDescription = !rebuildBody && fieldOrBlank(item.meta_description) && !/proof checks|medical statements|case studies|testimonials|real-world/i.test(fieldOrBlank(item.meta_description))
		? oneLine(fieldOrBlank(item.meta_description), 155)
		: oneLine(plan.meta_description, 155);
	const slug = slugify(!rebuildBody && fieldOrBlank(item.slug) && !isBadBlogTitle(fieldOrBlank(item.slug)) ? fieldOrBlank(item.slug) : plan.slug || title);
	const firstDraft = body;
	let repairedBody = rebuildBody
		? buildRefinedBlogHtml({ title, body, snapshot, seoTitle, metaDescription, index })
		: body;
	const wordCount = blogWordCount(repairedBody);
	const headingCount = blogHeadingCount(repairedBody);
	const excerpt = fieldOrBlank(item.excerpt) && !publicBlogHasInternalNotes(fieldOrBlank(item.excerpt)) ? fieldOrBlank(item.excerpt) : excerptFromBlog(repairedBody, title);
	const naturalKeywords = fieldOrBlank(item.natural_keywords) || [...plan.keywords, ...naturalKeywordsForBlog(title, snapshot).split(", ")].filter(Boolean).slice(0, 10).join(", ");
	const faqBlock = fieldOrBlank(item.faq_block) && !/medical statements/i.test(fieldOrBlank(item.faq_block)) ? fieldOrBlank(item.faq_block) : faqBlockForBlog(title, snapshot);
	const linkSuggestions = fieldOrBlank(item.internal_link_suggestions) || internalLinkSuggestions(snapshot);
	const warnings = blogWarnings(item, repairedBody, snapshot);
	const publishReadinessScore = publishReadinessScoreForItem(item, repairedBody, warnings);
	const sourceReferences = blogSourceReferences(snapshot).join("\n");
	const finalApproval = fieldOrBlank(item.final_approval) || (proofNeeded ? "Ready for human approval after proof check: add or verify the strongest proof before publishing." : "Needs human proof/context before publishing: proof assets are not clear enough yet.");
	const finalItem = { ...item, body: repairedBody, hook: item.hook || excerpt };
	const visualStrategy = imageVisualStrategyForItem(finalItem);
	const finalImagePrompt = buildImagePromptForItem(finalItem, snapshot);

	return {
		body: repairedBody,
		metadata: {
			blog_pipeline: "Brief -> Outline -> Draft -> Evidence check -> Copywriting pass -> SEO pass -> Brand voice pass -> Readability pass -> Image prompt -> Final approval",
			blog_pipeline_stages: [
				"Blog Brief",
				"Outline",
				"First Draft",
				"Evidence/Claim Check",
				"Copywriting Pass",
				"SEO Pass",
				"Brand Voice Pass",
				"Readability Pass",
				"Image Prompt Pass",
				"Final Approval Object",
			].join("\n"),
			blog_brief: fieldOrBlank(item.blog_brief) || [
				`Audience: ${audience}.`,
				`Search intent: ${searchIntent}`,
				`Core promise: explain the topic clearly enough that the reader knows what to check next.`,
				`Commercial angle: ${commercialAngle}.`,
				`Proof needed: ${proofNeeded}`,
				`CTA: review the issue, proof, or content path before committing.`,
				`Claims to avoid: ${claimGuard}`,
			].join("\n"),
			blog_outline: fieldOrBlank(item.blog_outline) || [
				`H1: ${title}`,
				"H2: Why this matters",
				"H2: The real problem to solve",
				"H2: What to check first",
				"H2: How BedlampDM should approach it",
				"H2: Proof and trust signals",
				"H2: Practical next step",
				"H2: FAQ",
			].join("\n"),
			first_draft_html: firstDraft,
			first_draft_excerpt: excerptFromBlog(firstDraft, item.title),
			evidence_check: fieldOrBlank(item.evidence_check) || `Grounded in saved business, website, persona, and research context. ${claimGuard} Verify proof before publishing.`,
			copywriting_pass: fieldOrBlank(item.copywriting_pass) || "Made the article more specific, sectioned, proof-aware, and less like a broad AI essay.",
			seo_title: seoTitle,
			meta_description: metaDescription,
			slug,
			natural_keywords: naturalKeywords,
			faq_block: faqBlock,
			internal_link_suggestions: linkSuggestions,
			source_references: sourceReferences,
			citation_policy: "Only cite saved website pages, saved research, and fresh news URLs. Any professional quote or opinion must be verified by a human before publishing.",
			excerpt,
			brand_voice_pass: fieldOrBlank(item.brand_voice_pass) || `Kept ${business} useful, calm, practical, and trust-led rather than hype-led.`,
			readability_pass: fieldOrBlank(item.readability_pass) || `Checked for clear H1, ${headingCount} H2 sections, short paragraphs, bullets, and a practical close. Approximate word count: ${wordCount}.`,
			image_prompt_pass: "Generated the blog cover prompt from the final article HTML and excerpt, not the first draft.",
			visual_strategy: fieldOrBlank(item.visual_strategy) || visualStrategy.strategy,
			visual_type: visualStrategy.visual_type,
			image_negative_prompt: fieldOrBlank(item.image_negative_prompt) || visualStrategy.negative_prompt,
			image_prompt: finalImagePrompt,
			warnings: warnings.length ? warnings.join("\n") : "None",
			publish_readiness_score: publishReadinessScore,
			final_approval: finalApproval,
			final_package: JSON.stringify({
				seo_title: seoTitle,
				meta_description: metaDescription,
				slug,
				excerpt,
				image_prompt: finalImagePrompt,
				publish_readiness_score: publishReadinessScore,
				warnings,
			}),
			final_html: repairedBody,
			final_title: title,
			blog_word_count: wordCount,
			blog_h2_count: headingCount,
			blog_structure_repaired: repairedBody !== body,
		},
	};
}

function escapeHtml(value: unknown): string {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function audienceLabel(profile: BusinessProfile, persona: Persona | null): string {
	const role = oneLine(persona?.role, 120);
	const name = oneLine(persona?.name, 120);
	if (/\b(temp|test|verification|codex|smoke)\b/i.test(`${name} ${role}`)) {
		return textToPoints(profile.target_segments)[0] || "the buyer";
	}
	return role || textToPoints(profile.target_segments)[0] || "the buyer";
}

function buyerTensionLine(pain: string): string {
	const clean = oneLine(pain, 220);
	if (!clean) return "Buyer tension: the audience needs a clearer reason to trust the next step.";
	if (/^(we|i|our|they|it|this|that)\b/i.test(clean) || clean.endsWith(".")) {
		return `Buyer tension: "${clean.replace(/"$/, "")}" is not a dead end. It is a signal to show proof, process, and why the next step is low-risk.`;
	}
	return `Buyer tension: ${clean}`;
}

function humorLine(level: "light" | "medium" | "bold", topic: string): string {
	if (level === "light") return "";
	if (level === "bold") return `Tiny uncomfortable truth: ${topic} rarely fails because people need more noise. It fails because the useful part is buried under polite fog.`;
	return `Small reality check: more content is not a strategy. It is usually just a louder calendar.`;
}

function usefulNewsSummary(news: NewsItem): string {
	if (!news.summary || /local fallback news signal/i.test(news.summary)) return news.angle;
	return news.summary;
}

function titleCaseSmart(value: string): string {
	return oneLine(value, 120)
		.toLowerCase()
		.replace(/\b(wordpress|seo|ux|ui|cta|faq|ai)\b/g, (match) => {
			const upper = match.toUpperCase();
			if (upper === "WORDPRESS") return "WordPress";
			return upper;
		})
		.replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
		.replace(/\bAnd\b/g, "and")
		.replace(/\bFor\b/g, "for")
		.replace(/\bWith\b/g, "with")
		.replace(/\bTo\b/g, "to")
		.replace(/\bOf\b/g, "of");
}

function cleanGeneratedTopic(value: string, fallback: string): string {
	const cleaned = oneLine(value, 160)
		.replace(/\([^)]*\)/g, "")
		.replace(/\bbuilds?\s+business\s+productivity\s+systems?[\s,]+not\s+only\s+websites?\.?/gi, "business productivity systems")
		.replace(/\bwith\s+a\s+strong\s+base\s+in\s+[^.,:;]+/gi, " ")
		.replace(/\b(best|hire|book|consultation|services?|service|consultants?|specialists?|agency|company)\b/gi, " ")
		.replace(/\b(South Africa|South|Africa|Centurion|Pretoria|Johannesburg|Johannesb\w*)\b/gi, " ")
		.replace(/\bfor\s+south african businesses\b/gi, "for businesses")
		.replace(/\bfor\s+small businesses\b/gi, "for small businesses")
		.replace(/\bfor\s+south african startups\b/gi, "for startups")
		.replace(/[,.]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
	return titleCaseSmart(cleaned || fallback);
}

function questionTitleFromTopic(topic: string, audience: string, role: GeneratedItem["content_role"]): string {
	const lowerTopic = topic.toLowerCase();
	const cleanAudience = oneLine(audience, 90).replace(/^the\s+/i, "");
	if (role === "marketing") {
		if (/\bchoose|compare|partner|agency|specialist\b/i.test(topic)) return `How to Choose ${topic} Without Guesswork`;
		return `When ${cleanAudience} Should Get Help with ${topic}`;
	}
	if (role === "news") return `What ${topic} Means for ${cleanAudience}`;
	if (/\bmistake|avoid|risk|problem\b/i.test(lowerTopic)) return `${topic}: What to Check Before It Costs You Enquiries`;
	if (/\bchecklist|guide|how\b/i.test(lowerTopic)) return titleCaseSmart(topic);
	return `What ${cleanAudience} Should Know About ${topic}`;
}

function titleForGeneratedItem(input: {
	campaign: string;
	channel: ContentChannel;
	role: GeneratedItem["content_role"];
	index: number;
	angle: string;
	pain: string;
	gap: string;
	news: NewsItem | null;
	profile: BusinessProfile;
	persona: Persona | null;
}): string {
	const { campaign, channel, role, index, angle, pain, gap, news, profile, persona } = input;
	const label = contentChannelProfiles[channel].label;
	const audience = audienceLabel(profile, persona);
	if (channel === "blog") {
		const topicSource = role === "news" && news ? news.title : angle || pain || gap || campaign;
		const topic = cleanGeneratedTopic(topicSource, profile.industry || campaign || "the buyer decision");
		return oneLine(questionTitleFromTopic(topic, audience, role), 110);
	}
	const topic = cleanGeneratedTopic(role === "news" && news ? news.title : angle || campaign, campaign || label);
	if (role === "marketing") return oneLine(`${topic}: A Low-Risk Next Step`, 100);
	if (role === "news") return oneLine(`${topic}: What Changed`, 100);
	return oneLine(`${topic}: A Practical Note`, 100);
}

function stripOuterQuotes(value: string): string {
	const normalized = value.trim();
	return normalized
		.replace(/^["'\u201c\u201d]\s*/, "")
		.replace(/\s*["'\u201c\u201d]$/, "")
		.trim();

}

function splitSentences(value: string): string[] {
	return value
		.split(/(?<=[.!?])\s+(?=(?:["'\u201c])?[A-Z0-9])/g)
		.map((item) => item.trim())
		.filter(Boolean);

}

function formatSocialPostText(value: string): string {
	const lines = stripOuterQuotes(value)
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) => line.trim())
		.filter((line, index, lines) => line || lines[index - 1]);
	const output: string[] = [];

	for (const line of lines) {
		if (/^([-*\u2022]|\d+[.)])\s+/.test(line) || /^https?:\/\//i.test(line)) {
			output.push(line);
			continue;
		}

		if (!line) {
			output.push("");
			continue;
		}


		const sentences = splitSentences(line);
		if (sentences.length <= 1) {
			output.push(line);
			continue;
		}

		for (const sentence of sentences) {
			output.push(sentence);
			output.push("");
		}
	}

	return output
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function compactXPost(value: string): string {
	const base = formatSocialPostText(value)
		.replace(/^[-*\u2022]\s+/gm, "")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
	if (base.length <= 275) return base;

	const lines = base.split(/\n+/).map((line) => line.trim()).filter(Boolean);
	const hook = lines[0] || firstMeaningfulLine(base);
	const usefulLines = lines
		.slice(1)
		.filter((line) => !/^soft cta:/i.test(line))
		.filter((line) => /\b(instead|because|proof|trust|buyer|takeaway|move|step|signal|gap|risk)\b/i.test(line))
		.slice(0, 2);
	const cta = lines.find((line) => /\b(review|read|save|check|ask|start|look at|compare)\b/i.test(line)) || "";
	const candidates = [hook, ...usefulLines, cta].filter(Boolean);
	let output = "";
	for (const line of candidates) {
		const next = output ? `${output}\n\n${line}` : line;
		if (next.length > 275) break;
		output = next;
	}
	return (output || hook).slice(0, 275).replace(/\s+\S*$/, "").trim();
}

function formatSocialPostForChannel(value: string, channel: ContentChannel): string {
	const base = formatSocialPostText(value)
		.replace(/\bSoft CTA:\s*/gi, "")
		.replace(/\b(Did you know|In today's world|Are you ready|Unlock|Transform your|Elevate your)\b[:,]?\s*/gi, "")
		.replace(/[ \t]+$/gm, "")
		.trim();
	if (channel === "x") return compactXPost(base);
	if (channel === "threads") {
		return base
			.split(/\n{2,}/)
			.map((block) => block.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 3).join("\n"))
			.filter(Boolean)
			.join("\n\n")
			.slice(0, 1500)
			.trim();
	}
	if (channel === "linkedin") {
		const lines = base
			.split("\n")
			.map((line) => line.trim())
			.map((line) => line.length > 150 && !/^-\s+/.test(line) ? splitSentences(line).join("\n") : line)
			.join("\n")
			.replace(/\n{3,}/g, "\n\n")
			.slice(0, 3000)
			.trim();
		return lines;
	}
	return base;
}

function joinContentLines(lines: string[]): string {
	return lines
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function formatSocialBody(input: {
	channel: ContentChannel;
	role: GeneratedItem["content_role"];
	campaign: string;
	contentMix: "balanced" | "education_first" | "news_led" | "problem_solution";
	profile: BusinessProfile;
	persona: Persona | null;
	angle: string;
	pain: string;
	gap: string;
	news: NewsItem | null;
	humor: "light" | "medium" | "bold";
}): string {
	const audience = audienceLabel(input.profile, input.persona);
	const business = input.profile.business_name || "the business";
	const offer = shortText(input.profile.offer_summary || input.campaign, 28);
	const proof = shortText(input.profile.proof_assets || input.profile.differentiation || "the process, proof, and buyer fit", 28);
	const joke = humorLine(input.humor, input.campaign);

	if (input.role === "marketing") {
		return [
			`Most buyers do not need a louder pitch.`,
			"",
			"They need a cleaner reason to trust the next step.",
			"",
			"Give them the useful part first:",
			"- Name the problem they already feel.",
			"- Show the proof they need to believe.",
			"- Make the next step feel smaller.",
			"",
			`For ${business}, the useful offer is simple: ${offer}.`,
			"",
			buyerTensionLine(input.pain),
			"",
			`Proof to lean on: ${proof}.`,
			"",
			"Soft CTA: if this sounds like the gap in your current system, start with a short review before buying anything.",
		]
			.join("\n")
			.replace(/\n{3,}/g, "\n\n")
			.trim();
	}

	if (input.role === "news" && input.news) {
		const sourceLabel = input.news.source === "local research fallback" ? "Research signal" : "Worth watching";
		const newsTitle = shortText(input.news.title, 18);
		return [
			`${sourceLabel}: ${newsTitle}`,
			"",
			`The useful part is not the headline. It is what the signal reveals about the ${audience} buyer.`,
			"",
			usefulNewsSummary(input.news),
			"",
			`Takeaway: ${input.angle}`,
			"",
			joke,
			"",
			"Practical move:",
			"- Turn the signal into one clearer answer.",
			"- Put that answer on your site, sales page, or follow-up sequence.",
			"- Keep the point useful before you ask for anything.",
		]
			.join("\n")
			.replace(/\n{3,}/g, "\n\n")
			.trim();
	}

	const problemSolution = input.contentMix === "problem_solution";
	return joinContentLines([
		problemSolution ? `The problem is rarely "not enough content."` : `Here is the content trap most teams fall into:`,
		"",
		`They publish what they want to say before proving why ${audience} should care.`,
		"",
		`A better angle: ${input.angle}`,
		"",
		buyerTensionLine(input.pain),
		"",
		`What to do instead:`,
		"- Name the buyer tension.",
		"- Show one proof point.",
		"- Give one useful next step.",
		"",
		joke,
		"",
		`That is how ${business} can sound useful before sounding salesy.`,
	]);
}

function formatNewsletterPlainBody(input: {
	title: string;
	role: GeneratedItem["content_role"];
	campaign: string;
	profile: BusinessProfile;
	persona: Persona | null;
	angle: string;
	pain: string;
	gap: string;
	news: NewsItem | null;
	humor: "light" | "medium" | "bold";
}): string {
	const audience = audienceLabel(input.profile, input.persona);
	const newsLine = input.news ? `This week, a useful signal stood out: ${input.news.title}.` : "";
	const joke = humorLine(input.humor, input.campaign);

	return [
		`Hi ${audience},`,
		"",
		newsLine,
		input.role === "marketing"
			? `The practical point: ${input.profile.business_name || "the business"} can help when the buyer needs ${shortText(input.profile.offer_summary || input.campaign, 34)}.`
			: `The practical point: ${input.angle}`,
		"",
		`The tension underneath it: ${input.pain}`,
		"",
		joke,
		"",
		"What to do this week:",
		"1. Pick one buyer question that keeps repeating.",
		"2. Answer it plainly, with proof.",
		"3. Make the next step feel smaller and safer.",
		"",
		"CTA: Book a short review if you want help turning this into a cleaner campaign path.",
	].filter(Boolean).join("\n");
}

function formatBlogPlainBody(input: {
	title: string;
	role: GeneratedItem["content_role"];
	campaign: string;
	profile: BusinessProfile;
	persona: Persona | null;
	angle: string;
	pain: string;
	gap: string;
	news: NewsItem | null;
	humor: "light" | "medium" | "bold";
}): string {
	const audience = audienceLabel(input.profile, input.persona);
	const business = input.profile.business_name || "the business";
	const newsLine = input.news ? `A current signal worth watching: ${input.news.title}.` : "";
	const offer = shortText(input.profile.offer_summary || input.campaign, 34);
	const proof = shortText(input.profile.proof_assets || input.profile.differentiation || "process, proof, and buyer fit", 32);

	return [
		`Most ${audience} buyers do not need more noise. They need a clearer reason to trust the next step.`,
		"",
		newsLine,
		"",
		`The useful angle for this post is simple: ${input.angle}`,
		"",
		"What this means for the buyer",
		"",
		buyerTensionLine(input.pain),
		"",
		`For ${business}, the stronger blog angle is not a broad pitch. It is a useful explanation connected to ${offer}.`,
		"",
		"What to make clear before asking for action",
		"",
		"- Name the tension the reader already feels.",
		"- Show the proof that reduces perceived risk.",
		"- Explain the process in plain language.",
		"- Give one practical next step.",
		"",
		`Proof to lean on: ${proof}.`,
		"",
		input.humor === "bold" ? "Tiny reality check: vague content is just a brochure wearing running shoes." : "",
		"",
		`Conclusion: ${input.gap}`,
	].filter(Boolean).join("\n");
}

function localCalendarItems(snapshot: KimiWorkspaceSnapshot, input: KimiJobInput): GeneratedItem[] {
	const slots = buildScheduleSlots(input);
	const channels = normalizeChannels(input.channels);
	const campaign = oneLine(input.campaign, 120) || "Monthly market note";
	const profile = snapshot.profile;
	const persona = selectedPersona(snapshot.personas, oneLine(input.persona_id, 80));
	const pains = sectionItems(snapshot.latest_research.brief, "pains-triggers");
	const gaps = sectionItems(snapshot.latest_research.brief, "market-gaps");
	const angles = sectionItems(snapshot.latest_research.brief, "messaging-angles");
	const websiteServices = textToPoints(snapshot.website_context?.services || "");
	const websiteThemes = textToPoints(snapshot.website_context?.content_themes || "");
	const websiteImportant = textToPoints(snapshot.website_context?.important_context || "");
	const seoBlogAngles = snapshot.seo_content_map?.payload.keywords
		.filter((keyword) => keyword.content_type.toLowerCase().includes("blog") || keyword.intent_stage !== "ready_to_work")
		.slice(0, 16)
		.map((keyword) => `${keyword.phrase} (${keyword.intent_label})`) || [];
	const seoCommercialAngles = snapshot.seo_content_map?.payload.keywords
		.filter((keyword) => keyword.intent_stage === "ready_to_work" || keyword.intent_stage === "comparing")
		.slice(0, 16)
		.map((keyword) => `${keyword.phrase} (${keyword.intent_label})`) || [];
	const businessAngles = textToPoints([profile.market_position, profile.differentiation, profile.positioning_canvas].join("\n"));
	const businessPains = textToPoints([profile.common_objections, profile.buying_triggers].join("\n"));
	const businessGaps = textToPoints([profile.offer_summary, profile.proof_assets].join("\n"));
	const personaPains = textToPoints(persona?.pain_points || "");
	const personaGoals = textToPoints(persona?.goals || "");
	const freshNews = usesFreshNews(input) ? snapshot.fresh_news : [];
	const humor = normalizeHumorLevel(input.humor_level);
	const contentMix = normalizeContentMix(input.content_mix);
	const output: GeneratedItem[] = [];

	channels.forEach((channel) => {
		slots.forEach((slot, index) => {
			const role = contentRoleForIndex(index, input, freshNews.length);
			const news = role === "news" && freshNews.length ? freshNews[index % freshNews.length] : null;
			const trendAngle = trendAngleForIndex(input, index);
			const angleSource = pickSourced(
				snapshot.context_settings,
				[
					{ key: "research_brief", label: "Research Brief", items: angles },
					{ key: "website_context", label: "Website Context", items: websiteThemes },
					{ key: "research_brief", label: "SEO Content Map", items: channel === "blog" ? seoBlogAngles : seoCommercialAngles },
					{ key: "business_context", label: "Business Context", items: businessAngles },
					{ key: "personas", label: "Persona", items: personaGoals },
				],
				index,
				"Make the next step clearer and lower risk for the buyer.",
			);
			const painSource = pickSourced(
				snapshot.context_settings,
				[
					{ key: "research_brief", label: "Research Brief", items: pains },
					{ key: "personas", label: "Persona", items: personaPains },
					{ key: "website_context", label: "Website Context", items: websiteImportant },
					{ key: "business_context", label: "Business Context", items: businessPains },
				],
				index,
				"buyers need proof, clarity, and a practical reason to respond.",
			);
			const gapSource = pickSourced(
				snapshot.context_settings,
				[
					{ key: "research_brief", label: "Research Brief", items: gaps },
					{ key: "website_context", label: "Website Context", items: websiteServices },
					{ key: "business_context", label: "Business Context", items: businessGaps },
					{ key: "personas", label: "Persona", items: textToPoints(persona?.decision_factors || "") },
				],
				index,
				"the audience needs a clearer reason to care before they trust the offer.",
			);
			const angle = angleSource.value;
			const pain = painSource.value;
			const gap = gapSource.value;
			const appliedAngle = role === "news" || news ? `${trendAngleLabels[trendAngle]} angle: ${angle}` : angle;
			const blogPlan = channel === "blog"
				? selectBlogArticlePlan({ title: "", body: [appliedAngle, pain, gap, news?.title || ""].join("\n"), snapshot, index })
				: null;
			const title = blogPlan?.title || titleForGeneratedItem({ campaign, channel, role, index, angle: appliedAngle, pain, gap, news, profile, persona });
			const labels = sourceLabels(
				news ? "Fresh News" : "",
				angleSource.label,
				painSource.label,
				gapSource.label,
				persona ? "Persona" : "",
			);
			const source_references = sourceReferencesForGeneratedItem({
				channel,
				title,
				body: "",
				scheduled_at: slot,
				content_role: role,
				news_item_id: news?.id,
				source_labels: labels,
			}, snapshot);
			const plainBody = channel === "newsletter"
				? formatNewsletterPlainBody({ title, role, campaign, profile, persona, angle: appliedAngle, pain, gap, news, humor })
				: channel === "blog"
					? formatBlogPlainBody({ title, role, campaign, profile, persona, angle: blogPlan?.search_intent || appliedAngle, pain: blogPlan?.problem || pain, gap: blogPlan?.next_step || gap, news, humor })
					: formatSocialBody({ channel, role, campaign, contentMix, profile, persona, angle: appliedAngle, pain, gap, news, humor });

			output.push({
				channel,
				title,
				body: channel === "newsletter" ? newsletterHtml(title, plainBody, snapshot, source_references) : channel === "blog" ? blogHtml(title, plainBody, snapshot) : plainBody,
				scheduled_at: slot,
				content_role: role,
				trend_angle: trendAngle,
				news_item_id: news?.id,
				source_labels: labels,
				source_references,
			});
		});
	});

	return output;
}

function generatedItemChunks(text: string): string[] {
	return text
		.split(/\n---+\n?/g)
		.flatMap((chunk) => chunk.split(/(?=^CHANNEL:\s*)/gim))
		.map((chunk) => chunk.replace(/^```[a-z]*\s*/i, "").replace(/\s*```\s*$/i, "").trim())
		.filter(Boolean);
}

function stripCodeFence(value: string): string {
	return value
		.replace(/^```[a-z]*\s*/i, "")
		.replace(/\s*```\s*$/i, "")
		.trim();
}

const generatedFieldNames = [
	"CHANNEL",
	"TITLE",
	"ROLE",
	"TREND_ANGLE",
	"SOURCE",
	"SOURCE_REFERENCES",
	"HOOK",
	"QUALITY_SCORE",
	"WHY_IT_WORKS",
	"PLATFORM_NOTES",
	"BLOG_BRIEF",
	"BLOG_OUTLINE",
	"EVIDENCE_CHECK",
	"COPYWRITING_PASS",
	"SEO_TITLE",
	"META_DESCRIPTION",
	"SLUG",
	"NATURAL_KEYWORDS",
	"FAQ_BLOCK",
	"INTERNAL_LINK_SUGGESTIONS",
	"EXCERPT",
	"BRAND_VOICE_PASS",
	"READABILITY_PASS",
	"FINAL_APPROVAL",
	"PUBLISH_READINESS_SCORE",
	"WARNINGS",
	"BODY",
] as const;

function generatedField(chunk: string, field: string): string {
	if (field === "BODY") {
		const bodyMatch = /^BODY:\s*([\s\S]+)$/im.exec(chunk);
		return bodyMatch ? bodyMatch[1].trim() : "";
	}
	const otherFields = generatedFieldNames.filter((name) => name !== field).join("|");
	const match = new RegExp(`^${field}:\\s*([\\s\\S]*?)(?=\\n(?:${otherFields}):|$)`, "im").exec(chunk);
	return match ? match[1].trim() : "";
}

function stripGeneratedFieldsFromBody(chunk: string): string {
	let body = chunk;
	for (const field of generatedFieldNames) {
		if (field === "BODY") {
			body = body.replace(/^BODY:\s*/gim, "");
			continue;
		}
		const otherFields = generatedFieldNames.filter((name) => name !== field).join("|");
		body = body.replace(new RegExp(`^${field}:\\s*[\\s\\S]*?(?=\\n(?:${otherFields}):|$)`, "gim"), "");
	}
	return body.trim();
}

function parseGeneratedItems(text: string, fallbackChannel: ContentChannel, slots: string[]): GeneratedItem[] {
	const chunks = generatedItemChunks(text);
	const items: GeneratedItem[] = [];

	chunks.forEach((chunk, index) => {
		const channelValue = generatedField(chunk, "CHANNEL");
		const titleValue = generatedField(chunk, "TITLE");
		const roleValue = generatedField(chunk, "ROLE");
		const trendAngleValue = generatedField(chunk, "TREND_ANGLE");
		const sourceValue = generatedField(chunk, "SOURCE");
		const sourceReferencesValue = generatedField(chunk, "SOURCE_REFERENCES");
		const qualityValue = generatedField(chunk, "QUALITY_SCORE");
		let body = generatedField(chunk, "BODY") || stripGeneratedFieldsFromBody(chunk);
		body = stripCodeFence(body);
		if (!body) return;
		const role = String(roleValue || "").toLowerCase();
		const contentRole = role.includes("marketing")
			? "marketing"
			: role.includes("news") || role.includes("trend")
				? "news"
				: "helpful";

		items.push({
			channel: channelValue ? normalizeChannel(channelValue) : fallbackChannel,
			title: oneLine(titleValue || shortText(body, 8), 180),
			body,
			scheduled_at: slots[index % Math.max(1, slots.length)] || "",
			content_role: contentRole,
			trend_angle: normalizeTrendAngle(trendAngleValue, "auto") === "auto"
				? ""
				: normalizeTrendAngle(trendAngleValue, "auto"),
			hook: oneLine(generatedField(chunk, "HOOK"), 160),
			why_it_works: cleanText(generatedField(chunk, "WHY_IT_WORKS"), 700),
			platform_notes: cleanText(generatedField(chunk, "PLATFORM_NOTES"), 700),
			blog_brief: fieldOrBlank(generatedField(chunk, "BLOG_BRIEF")),
			blog_outline: fieldOrBlank(generatedField(chunk, "BLOG_OUTLINE")),
			evidence_check: fieldOrBlank(generatedField(chunk, "EVIDENCE_CHECK")),
			copywriting_pass: fieldOrBlank(generatedField(chunk, "COPYWRITING_PASS")),
			seo_title: fieldOrBlank(generatedField(chunk, "SEO_TITLE")),
			meta_description: fieldOrBlank(generatedField(chunk, "META_DESCRIPTION")),
			slug: fieldOrBlank(generatedField(chunk, "SLUG")),
			natural_keywords: fieldOrBlank(generatedField(chunk, "NATURAL_KEYWORDS")),
			faq_block: fieldOrBlank(generatedField(chunk, "FAQ_BLOCK")),
			internal_link_suggestions: fieldOrBlank(generatedField(chunk, "INTERNAL_LINK_SUGGESTIONS")),
			excerpt: fieldOrBlank(generatedField(chunk, "EXCERPT")),
			brand_voice_pass: fieldOrBlank(generatedField(chunk, "BRAND_VOICE_PASS")),
			readability_pass: fieldOrBlank(generatedField(chunk, "READABILITY_PASS")),
			final_approval: fieldOrBlank(generatedField(chunk, "FINAL_APPROVAL")),
			publish_readiness_score: generatedField(chunk, "PUBLISH_READINESS_SCORE") ? clampInt(generatedField(chunk, "PUBLISH_READINESS_SCORE"), 70, 0, 100) : undefined,
			warnings: fieldOrBlank(generatedField(chunk, "WARNINGS")),
			quality_score: qualityValue ? clampInt(qualityValue, 70, 0, 100) : undefined,
			source_labels: sourceValue
				? sourceLabels(...sourceValue.split(/[,>|/]/).map((label) => label.trim()))
				: ["Kimi Output"],
			source_references: sourceReferences(...splitSourceReferenceLines(sourceReferencesValue)),
		});
	});

	return items;
}

function artifactTypeForKind(kind: KimiJobKind): KimiArtifactType {
	if (kind === "chat") return "chat_reply";
	if (kind === "calendar_batch") return "calendar_draft";
	return kind;
}

function localOutputForJob(job: KimiJob, snapshot: KimiWorkspaceSnapshot): string {
	if (job.kind === "chat") {
		return buildChatReply(snapshot, job.input);
	}

	if (job.kind === "newsletter_improvement") return buildNewsletterImprovement(snapshot, job.input);
	if (job.kind === "persona_refinement") return buildPersonaRefinement(snapshot, job.input);
	if (job.kind === "research_summary") return buildResearchSummary(snapshot);
	return buildCampaignBrief(snapshot, job.input);
}

function deepRequest(job: KimiJob): boolean {
	const haystack = [job.kind, job.input.message, job.input.generation_notes, job.input.campaign].join(" ").toLowerCase();
	return /\b(strategy|strategic|audit|research|campaign|persona|calendar|plan|analy[sz]e|diagnose|full|detailed|generate)\b/.test(
		haystack,
	);
}

export async function runKimiJob(id: string): Promise<KimiJob> {
	let job = updateKimiJob(id, {
		status: "running",
		progress: 20,
		stage: "Building Astro workspace context",
		error: "",
	});
	const snapshot = buildKimiWorkspaceSnapshot();
	const prompt = effectiveGeneratorPrompt(job, snapshot);

	job = updateKimiJob(id, {
		status: "running",
		progress: 45,
		stage: "Generating Kimi output",
		prompt,
	});
	logPromptAuditEvent({
		prompt_id: promptOverrideIdForKimiKind(normalizeKind(job.input.kind || job.kind)),
		job_id: job.id,
		channel: normalizeChannels(job.input.channels).join(",") || job.kind,
		title: job.title,
		model: job.model,
		prompt,
		notes: "Kimi job prompt used for generation. Output items are saved separately after parsing.",
	});

	let method = "Local Astro fallback synthesis. Add BDLP_KIMI_API_KEY or KIMI_API_KEY to the Astro server environment for live Kimi.";
	let text = "";
	let model = job.model;

	try {
		const kimi = await callKimi(prompt, deepRequest(job));
		if (kimi) {
			text = kimi.text;
			model = kimi.model;
			method = `Kimi-assisted generation using ${kimi.model}.`;
		}
	} catch (error) {
		method = `Local Astro fallback after Kimi call failed: ${error instanceof Error ? error.message : "unknown error"}.`;
	}

	if (!text) {
		text =
			job.kind === "calendar_batch"
				? localCalendarItems(snapshot, job.input)
						.map((item) => enrichGeneratedItem(item, snapshot))
						.map((item, outputIndex) => [
							`CHANNEL: ${item.channel}`,
							`TITLE: ${item.title}`,
							`ROLE: ${item.content_role}`,
							`TREND_ANGLE: ${item.trend_angle || trendAngleForIndex(job.input, outputIndex)}`,
							`SOURCE: ${item.source_labels.join(", ")}`,
							`SOURCE_REFERENCES: ${(item.source_references || sourceReferencesForGeneratedItem(item, snapshot)).join("\n") || "None"}`,
							`HOOK: ${item.hook || firstMeaningfulLine(item.body)}`,
							`QUALITY_SCORE: ${item.quality_score || qualityScoreForItem(item)}`,
							`WHY_IT_WORKS: ${item.why_it_works || whyItemWorks(item)}`,
							`PLATFORM_NOTES: ${item.platform_notes || platformNotesForChannel(item.channel)}`,
							`BLOG_BRIEF: ${item.channel === "blog" ? "Generated locally from saved business, research, website, and persona context." : "N/A"}`,
							`BLOG_OUTLINE: ${item.channel === "blog" ? "H1 plus scannable H2 sections, proof check, FAQ, and practical next step." : "N/A"}`,
							`EVIDENCE_CHECK: ${item.channel === "blog" ? "Human should verify claims, proof points, examples, and any medical-sensitive wording before publishing." : "N/A"}`,
							`COPYWRITING_PASS: ${item.channel === "blog" ? "Local draft uses simple, practical, proof-aware language." : "N/A"}`,
							`SEO_TITLE: ${item.channel === "blog" ? oneLine(`${item.title} | ${snapshot.profile.business_name || "Blog"}`, 68) : "N/A"}`,
							`META_DESCRIPTION: ${item.channel === "blog" ? oneLine(`A practical guide to ${item.title.toLowerCase()} with proof checks and a clear next step.`, 155) : "N/A"}`,
							`SLUG: ${item.channel === "blog" ? slugify(item.title) : "N/A"}`,
							`NATURAL_KEYWORDS: ${item.channel === "blog" ? naturalKeywordsForBlog(item.title, snapshot) : "N/A"}`,
							`FAQ_BLOCK: ${item.channel === "blog" ? faqBlockForBlog(item.title, snapshot) : "N/A"}`,
							`INTERNAL_LINK_SUGGESTIONS: ${item.channel === "blog" ? internalLinkSuggestions(snapshot) : "N/A"}`,
							`EXCERPT: ${item.channel === "blog" ? excerptFromBlog(item.body, item.title) : "N/A"}`,
							`BRAND_VOICE_PASS: ${item.channel === "blog" ? "Useful before salesy, confident but not hypey, simple language." : "N/A"}`,
							`READABILITY_PASS: ${item.channel === "blog" ? "Short paragraphs, scannable headings, bullets where useful, no repeated ideas." : "N/A"}`,
							`FINAL_APPROVAL: ${item.channel === "blog" ? "Ready for human approval after proof check." : "N/A"}`,
							`PUBLISH_READINESS_SCORE: ${publishReadinessScoreForItem(item, item.body, [])}`,
							`WARNINGS: None`,
							`BODY: ${item.body}`,
							"---",
						].join("\n"))
						.join("\n")
				: localOutputForJob(job, snapshot);
	}

	job = updateKimiJob(id, {
		status: "running",
		progress: 78,
		stage: "Saving Kimi artifacts",
		model,
	});

	const savedDraftIds: string[] = [];
	const savedContentItemIds: string[] = [];
	const savedBlogDraftIds: string[] = [];
	let artifactsSaved = 0;
	let newsletterDraftsSaved = 0;
	let contentItemsSaved = 0;
	let blogDraftsSaved = 0;
	let socialImagesGenerated = 0;
	let socialImagesBlocked = 0;
	let socialImagesFailed = 0;

	if (job.kind === "calendar_batch") {
		const slots = buildScheduleSlots(job.input);
		const channels = normalizeChannels(job.input.channels);
		const generated = parseGeneratedItems(text, channels[0] || "newsletter", slots);
		const expected = slots.length * channels.length;
		const fallbackItems = localCalendarItems(snapshot, job.input);
		const items = generated.length >= expected ? generated.slice(0, expected) : fallbackItems;
		const imageGenerationEnabled = /^(1|true|yes|on)$/i.test(getServerEnvAny(["BDLP_GENERATE_SOCIAL_IMAGES"], "false"));
		const imageGenerationStatus = imageGenerationEnabled ? "queued" : "none";
		const imageGenerationNote = imageGenerationEnabled
			? "GPT Image prompt is ready. Generate the image from the calendar when you want to spend one render."
			: "Image generation is disabled with BDLP_GENERATE_SOCIAL_IMAGES; the GPT Image prompt is saved for later.";
		const mediaGenerationParkedReason = "Video generation is parked while text and GPT Image production are refined.";
		const baseUniquenessRecords = loadContentUniquenessRecords(1200);
		const currentBatchUniquenessRecords: ContentUniquenessRecord[] = [];
		const preparedItems: Array<{
			item: GeneratedItem;
			body: string;
			blogEditorial: BlogEditorialPackage | null;
			finalTitle: string;
			uniquenessReport: ContentUniquenessReport | null;
			uniquenessAttempts: number;
			uniquenessAngle: string;
		}> = [];

		items.forEach((originalItem, index) => {
			const fallbackItem = fallbackItems[index];
			const rawItem = originalItem.channel !== "newsletter" && originalItem.channel !== "blog" && isWeakSocialBody(originalItem.body) && fallbackItem
				? {
						...fallbackItem,
						channel: originalItem.channel,
						title: originalItem.title || fallbackItem.title,
						scheduled_at: originalItem.scheduled_at || fallbackItem.scheduled_at,
						content_role: originalItem.content_role || fallbackItem.content_role,
						trend_angle: originalItem.trend_angle || fallbackItem.trend_angle,
						source_labels: sourceLabels(...(originalItem.source_labels || []), ...(fallbackItem.source_labels || []), "Quality Guard"),
					}
				: originalItem;
			const item = enrichGeneratedItem(rawItem, snapshot);
			if (!item.trend_angle) item.trend_angle = trendAngleForIndex(job.input, index);
			let body = cleanText(item.body, 30000);
			if (item.channel === "newsletter" && !/<html|<section|<p|<h1/i.test(body)) {
				body = newsletterHtml(item.title, body, snapshot, item.source_references || []);
			} else if (item.channel === "blog" && !/<html|<article|<section|<p|<h1/i.test(body)) {
				body = blogHtml(item.title, body, snapshot);
			} else if (item.channel !== "newsletter" && item.channel !== "blog") {
				body = formatSocialPostForChannel(body, item.channel);
			}
			let blogEditorial: BlogEditorialPackage | null = null;
			let uniquenessReport: ContentUniquenessReport | null = null;
			let uniquenessAttempts = 0;
			let uniquenessAngle = "";
			if (item.channel === "blog") {
				const uniqueBlog = buildUniqueBlogEditorial({
						title: item.title,
						body,
						campaign: job.input.campaign,
						content_role: item.content_role,
						persona_id: job.input.persona_id,
						source_labels: item.source_labels,
						source_references: item.source_references,
						index,
				}, snapshot, [...baseUniquenessRecords, ...currentBatchUniquenessRecords]);
				blogEditorial = uniqueBlog.editorial;
				uniquenessReport = uniqueBlog.report;
				uniquenessAttempts = uniqueBlog.attempts;
				uniquenessAngle = uniqueBlog.angle;
			}
			if (blogEditorial) {
				body = blogEditorial.final.html;
			}
			const finalTitle = item.channel === "blog"
				? String(blogEditorial?.final.title || item.title)
				: item.title;
			if (item.channel === "blog") {
				currentBatchUniquenessRecords.push(uniquenessRecordForCandidate({
					id: `job:${job.id}:${index}`,
					channel: item.channel,
					title: finalTitle,
					body,
					status: uniquenessReport?.verdict || "candidate",
				}));
			}
			preparedItems.push({
				item,
				body,
				blogEditorial,
				finalTitle,
				uniquenessReport,
				uniquenessAttempts,
				uniquenessAngle,
			});
		});
		const blogEditorialBySlot = new Map<string, BlogEditorialPackage>();
		preparedItems.forEach((prepared) => {
			if (
				prepared.item.channel === "blog" &&
				prepared.item.scheduled_at &&
				prepared.blogEditorial?.quality_gate.passed &&
				prepared.uniquenessReport?.is_unique
			) {
				blogEditorialBySlot.set(prepared.item.scheduled_at, prepared.blogEditorial);
			}
		});

		for (const [preparedIndex, prepared] of preparedItems.entries()) {
			const { item, blogEditorial } = prepared;
			let { body, finalTitle } = prepared;
			let uniquenessReport = prepared.uniquenessReport;
			let uniquenessAttempts = prepared.uniquenessAttempts;
			let uniquenessAngle = prepared.uniquenessAngle;
			const derivedFromBlogEditorial = !blogEditorial && item.scheduled_at
				? blogEditorialBySlot.get(item.scheduled_at) || null
				: null;
			if (derivedFromBlogEditorial && item.channel === "newsletter") {
				finalTitle = derivedTitleFromBlogPackage(derivedFromBlogEditorial, item.channel, item.title);
				body = newsletterHtml(finalTitle, newsletterPlainFromBlogPackage(derivedFromBlogEditorial), snapshot, splitSourceReferenceLines(derivedFromBlogEditorial.final.source_references));
			} else if (derivedFromBlogEditorial && item.channel !== "blog") {
				finalTitle = derivedTitleFromBlogPackage(derivedFromBlogEditorial, item.channel, item.title);
				body = socialPostFromBlogPackage(derivedFromBlogEditorial, item.channel);
			}
			if (!blogEditorial) {
				const uniqueDraft = ensureUniqueNonBlogDraft({
					item,
					body,
					title: finalTitle,
					snapshot,
					records: [...baseUniquenessRecords, ...currentBatchUniquenessRecords],
					derivedFromBlogEditorial,
				});
				body = uniqueDraft.body;
				finalTitle = uniqueDraft.title;
				uniquenessReport = uniqueDraft.report;
				uniquenessAttempts = uniqueDraft.attempts;
				uniquenessAngle = uniqueDraft.angle;
				currentBatchUniquenessRecords.push(uniquenessRecordForCandidate({
					id: `job:${job.id}:${preparedIndex}`,
					channel: item.channel,
					title: finalTitle,
					body,
					status: uniquenessReport.verdict,
				}));
			}
			const visualStrategy = imageVisualStrategyForItem({ ...item, body });
			const sourceReferenceLines = sourceRefsForClaimCheck(item, blogEditorial);
			const sourceReferenceRecords = sourceProvenanceForGeneratedItem(sourceReferenceLines, item);
			const sourceReferenceTextValue = sourceReferenceText(sourceReferenceRecords) || sourceReferenceLines.join("\n");
			const sourceReferenceDataValue = sourceReferenceDataJson(sourceReferenceRecords);
			const sourceClaimCheck = checkSourceClaims({
				title: finalTitle,
				body,
				channel: item.channel,
				content_role: item.content_role,
				source_labels: item.source_labels,
				source_references: sourceReferenceLines,
			});
			const humanVoiceReport = scoreHumanVoice({
				title: finalTitle,
				body,
				channel: item.channel,
			});
			const baseWarnings = item.channel === "blog"
				? [
						...(blogEditorial?.quality_gate.blockers || []),
						...(blogEditorial?.quality_gate.warnings || []),
					]
				: fieldOrBlank(item.warnings) && !/^none$/i.test(fieldOrBlank(item.warnings))
					? [fieldOrBlank(item.warnings)]
					: [];
			const warnings = withUniquenessWarning([...baseWarnings, ...sourceClaimWarnings(sourceClaimCheck), ...humanVoiceReport.warnings], uniquenessReport);
			const basePublishReadinessScore = blogEditorial
				? blogEditorial.final.publish_readiness_score
				: derivedFromBlogEditorial
					? Math.max(
							publishReadinessScoreForItem({ ...item, body }, body, baseWarnings),
							Math.max(
								70,
								Math.min(94, derivedFromBlogEditorial.quality_gate.score - (item.channel === "newsletter" ? 6 : 8)),
							),
						)
					: publishReadinessScoreForItem({ ...item, body }, body, baseWarnings);
			const uniquenessCappedScore = uniquenessReport && !uniquenessReport.is_unique
				? Math.min(basePublishReadinessScore, uniquenessReport.verdict === "duplicate" ? 38 : 62)
				: basePublishReadinessScore;
			const humanVoicePenalty = humanVoiceReport.score < 82 ? Math.min(18, 82 - humanVoiceReport.score) : 0;
			const humanVoiceReadinessCap = humanVoiceReport.score < 60 ? 62 : humanVoiceReport.score < 75 ? 78 : 100;
			const publishReadinessScore = Math.max(0, Math.min(
				uniquenessCappedScore - sourceClaimCheck.score_penalty - humanVoicePenalty,
				sourceClaimCheck.readiness_cap,
				humanVoiceReadinessCap,
			));
			const saveStatus = (uniquenessReport && !uniquenessReport.is_unique) || !sourceClaimCheck.passed || humanVoiceReport.score < 55 ? "draft" : "review";
			const blogSaveStatus = (uniquenessReport && !uniquenessReport.is_unique) || !sourceClaimCheck.passed || humanVoiceReport.score < 55
				? "draft"
				: blogEditorial?.final.status || "draft";
			const finalImagePrompt = item.channel === "blog"
				? String(blogEditorial?.final.image_prompt || item.image_prompt || buildImagePromptForItem({ ...item, body }, snapshot))
				: String(item.image_prompt || buildImagePromptForItem({ ...item, body }, snapshot));

			const metadata: JsonRecord = {
				campaign: oneLine(job.input.campaign, 180),
				persona_id: oneLine(job.input.persona_id, 80),
				ai_model: `kimi:${model}`,
				content_role: item.content_role,
				trend_angle: item.trend_angle || "",
				trend_angle_label: item.trend_angle ? trendAngleLabel(item.trend_angle) : "",
				hook: item.hook || firstMeaningfulLine(body),
				why_it_works: item.why_it_works || whyItemWorks({ ...item, body }),
				platform_notes: item.platform_notes || platformNotesForChannel(item.channel),
				quality_score: item.quality_score || qualityScoreForItem({ ...item, body }),
				image_prompt: finalImagePrompt,
				visual_strategy: item.visual_strategy || visualStrategy.strategy,
				visual_type: visualStrategy.visual_type,
				image_negative_prompt: item.image_negative_prompt || visualStrategy.negative_prompt,
				warnings: warnings.length ? warnings.join("\n") : "None",
				publish_readiness_score: publishReadinessScore,
				media_generation_parked: !imageGenerationEnabled,
				media_generation_note: imageGenerationNote,
				derived_from_blog_package: Boolean(derivedFromBlogEditorial),
				derived_from_blog_title: derivedFromBlogEditorial?.final.title || "",
				derived_from_blog_score: derivedFromBlogEditorial?.quality_gate.score || 0,
				...contentUniquenessMetadata(uniquenessReport, uniquenessAttempts, uniquenessAngle),
				source_claim_check_status: sourceClaimCheck.status,
				source_claim_check_summary: sourceClaimCheckSummary(sourceClaimCheck),
				source_claim_requires_public_source: sourceClaimCheck.requires_public_source,
				source_claim_has_public_source: sourceClaimCheck.has_public_source,
				source_claim_triggers: sourceClaimCheck.triggers,
				source_claim_public_urls: sourceClaimCheck.public_urls,
				source_claim_score_penalty: sourceClaimCheck.score_penalty,
				human_voice_score: humanVoiceReport.score,
				human_voice_summary: humanVoiceReport.summary,
				human_voice_warnings: humanVoiceReport.warnings.length ? humanVoiceReport.warnings.join("\n") : "None",
				human_voice_filler_hits: humanVoiceReport.filler_hits,
				human_voice_long_sentence_count: humanVoiceReport.long_sentence_count,
				human_voice_vague_claim_count: humanVoiceReport.vague_claim_count,
				human_voice_polished_phrase_count: humanVoiceReport.polished_phrase_count,
				news_item_id: item.news_item_id || "",
				source_labels: item.source_labels || [],
				source_references: sourceReferenceTextValue,
				source_reference_data: sourceReferenceRecords,
				source_provenance: sourceReferenceRecords,
				...(blogEditorial ? {
					blog_editorial_package_version: blogEditorial.version,
					blog_pipeline: "Research pack -> Claim ledger -> Outline -> First draft -> Evidence check -> Copy edit -> SEO pass -> Brand voice pass -> Final article -> Quality gate",
					blog_brief: blogEditorial.research_pack.core_promise,
					blog_outline: blogEditorial.pipeline.outline.map((entry) => `${entry.level.toUpperCase()}: ${entry.text} - ${entry.purpose}`).join("\n"),
					evidence_check: blogEditorial.pipeline.evidence_check.claim_ledger.map((claim) => `${claim.status}: ${claim.claim} (${claim.review_note})`).join("\n"),
					copywriting_pass: [
						...blogEditorial.pipeline.copy_edit.editor_notes,
						blogEditorial.pipeline.copy_edit.removed_ai_tells.length ? `Removed AI tells: ${blogEditorial.pipeline.copy_edit.removed_ai_tells.join(", ")}` : "No banned AI-tell phrases remained after editing.",
					].join("\n"),
					seo_title: blogEditorial.final.seo_title,
					meta_description: blogEditorial.final.meta_description,
					slug: blogEditorial.final.slug,
					natural_keywords: blogEditorial.final.natural_keywords,
					faq_block: blogEditorial.final.faq_block,
					internal_link_suggestions: blogEditorial.final.internal_link_suggestions,
					source_references: sourceReferenceTextValue,
					source_reference_data: sourceReferenceRecords,
					source_provenance: sourceReferenceRecords,
					excerpt: blogEditorial.final.excerpt,
					brand_voice_pass: blogEditorial.pipeline.brand_voice_pass.checks.join("\n"),
					readability_pass: `${blogEditorial.quality_gate.word_count} words, ${blogEditorial.quality_gate.h2_count} H2 sections, ${blogEditorial.quality_gate.source_count} source references.`,
					final_approval: blogEditorial.quality_gate.passed ? "Ready for human approval after proof check." : "Needs editorial fixes before review approval.",
					editorial_package: JSON.stringify(blogEditorial),
				} : {}),
			};

			if (item.channel === "newsletter") {
				const draft = saveNewsletterDraft({
					title: finalTitle,
					body,
					status: saveStatus,
					scheduled_at: item.scheduled_at,
					persona_id: oneLine(job.input.persona_id, 80),
					campaign: oneLine(job.input.campaign, 180),
					ai_model: `kimi:${model}`,
					source_research_job_id: snapshot.latest_research.id,
					source_references: sourceReferenceTextValue,
					source_reference_data: sourceReferenceDataValue,
					human_voice_score: humanVoiceReport.score,
					human_voice_warnings: String(metadata.human_voice_warnings || ""),
					publish_readiness_score: publishReadinessScore,
					approval_warnings: String(metadata.warnings || ""),
					image_prompt: finalImagePrompt,
					image_generation_status: imageGenerationStatus,
					image_generation_error: imageGenerationEnabled ? "" : imageGenerationNote,
				});
				metadata.newsletter_draft_id = draft.id;
				savedDraftIds.push(draft.id);
				newsletterDraftsSaved += 1;
			} else if (item.channel === "blog") {
				const blogId = randomUUID();
				metadata.blog_draft_id = blogId;
				const artifact = saveArtifact({
					job_id: job.id,
					type: "calendar_draft",
					title: finalTitle,
					body,
					channel: item.channel,
					status: blogSaveStatus,
					scheduled_at: item.scheduled_at,
					metadata,
				});
				const blog = saveBlogDraft({
					id: blogId,
					title: finalTitle,
					body,
					status: blogSaveStatus,
					scheduled_at: item.scheduled_at,
					persona_id: oneLine(job.input.persona_id, 80),
					campaign: oneLine(job.input.campaign, 180),
					ai_model: `kimi:${model}`,
					source_kimi_job_id: job.id,
					source_artifact_id: artifact.id,
					source_research_job_id: snapshot.latest_research.id,
					image_prompt: String(metadata.image_prompt || ""),
					seo_title: String(metadata.seo_title || ""),
					meta_description: String(metadata.meta_description || ""),
					slug: String(metadata.slug || ""),
					natural_keywords: String(metadata.natural_keywords || ""),
					excerpt: String(metadata.excerpt || ""),
					source_references: String(metadata.source_references || ""),
					source_reference_data: sourceReferenceDataValue,
					human_voice_score: humanVoiceReport.score,
					human_voice_warnings: String(metadata.human_voice_warnings || ""),
					editorial_package: String(metadata.editorial_package || ""),
					publish_readiness_score: Number(metadata.publish_readiness_score) || 0,
					approval_warnings: String(metadata.warnings || ""),
					image_generation_status: imageGenerationStatus,
					image_generation_error: imageGenerationEnabled ? "" : imageGenerationNote,
				});
				savedBlogDraftIds.push(blog.id);
				blogDraftsSaved += 1;
				artifactsSaved += 1;
				continue;
			} else {
				const contentItemId = randomUUID();
				metadata.content_item_id = contentItemId;
				const artifact = saveArtifact({
					job_id: job.id,
					type: "calendar_draft",
					title: finalTitle,
					body,
					channel: item.channel,
					status: saveStatus,
					scheduled_at: item.scheduled_at,
					metadata,
				});
				const contentItem = saveSocialContentItem({
					id: contentItemId,
					title: finalTitle,
					body,
					channel: item.channel,
					status: saveStatus,
					scheduled_at: item.scheduled_at,
					persona_id: oneLine(job.input.persona_id, 80),
					campaign: oneLine(job.input.campaign, 180),
					ai_model: `kimi:${model}`,
					source_kimi_job_id: job.id,
					source_artifact_id: artifact.id,
					source_research_job_id: snapshot.latest_research.id,
					source_references: sourceReferenceTextValue,
					source_reference_data: sourceReferenceDataValue,
					human_voice_score: humanVoiceReport.score,
					human_voice_warnings: String(metadata.human_voice_warnings || ""),
					publish_readiness_score: publishReadinessScore,
					approval_warnings: String(metadata.warnings || ""),
					image_prompt: finalImagePrompt,
					image_generation_status: imageGenerationStatus,
					image_generation_error: imageGenerationEnabled ? "" : imageGenerationNote,
				});
				savedContentItemIds.push(contentItem.id);
				contentItemsSaved += 1;
				artifactsSaved += 1;
				continue;
			}

			saveArtifact({
				job_id: job.id,
				type: "calendar_draft",
				title: finalTitle,
				body,
				channel: item.channel,
				status: saveStatus,
				scheduled_at: item.scheduled_at,
				metadata,
			});
			artifactsSaved += 1;
		}
	} else {
		const type = artifactTypeForKind(job.kind);
		saveArtifact({
			job_id: job.id,
			type,
			title: job.title,
			body: text,
			metadata: {
				campaign: oneLine(job.input.campaign, 180),
				persona_id: oneLine(job.input.persona_id, 80),
				ai_model: `kimi:${model}`,
			},
		});
		artifactsSaved += 1;
	}

	return updateKimiJob(id, {
		status: "complete",
		progress: 100,
		stage: "Kimi output saved",
		model,
		output: {
			method,
			text,
			artifacts_saved: artifactsSaved,
			newsletter_drafts_saved: newsletterDraftsSaved,
			saved_draft_ids: savedDraftIds,
			content_items_saved: contentItemsSaved,
			saved_content_item_ids: savedContentItemIds,
			blog_drafts_saved: blogDraftsSaved,
			saved_blog_draft_ids: savedBlogDraftIds,
			social_images_generated: socialImagesGenerated,
			social_images_blocked: socialImagesBlocked,
			social_images_failed: socialImagesFailed,
		},
		completed_at: nowIso(),
	});
}
