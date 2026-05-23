import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { textToPoints, type BusinessProfile } from "../data/bdlp";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { getLatestResearchJob } from "./research-db";
import { getPersonas } from "./persona-db";
import { getLatestWebsiteContext } from "./website-context-db";

type JsonRecord = Record<string, unknown>;

export type SeoIntentStage = "learning" | "problem_aware" | "comparing" | "ready_to_work";

export type SeoKeywordPhrase = {
	id: string;
	phrase: string;
	cluster_id: string;
	cluster_label: string;
	intent_stage: SeoIntentStage;
	intent_label: string;
	transactional_intent_score: number;
	funnel_stage: string;
	audience: string;
	content_type: string;
	recommended_page: string;
	recommended_title: string;
	cta: string;
	rationale: string;
	priority: number;
};

export type SeoContentCluster = {
	id: string;
	label: string;
	pillar_title: string;
	commercial_angle: string;
	keywords: SeoKeywordPhrase[];
	content_plan: Array<{
		type: string;
		title: string;
		intent: string;
		primary_keyword: string;
		supporting_keywords: string[];
		cta: string;
	}>;
};

export type SeoContentMapPayload = {
	generated_at: string;
	seed_theme: string;
	target_region: string;
	service_focus: string;
	summary: string;
	context_sources: string[];
	clusters: SeoContentCluster[];
	keywords: SeoKeywordPhrase[];
	mindmap: JsonRecord;
};

export type SeoContentMap = {
	id: string;
	title: string;
	payload: SeoContentMapPayload;
	created_at: string;
};

type SeoContentMapRow = {
	id: string;
	title: string;
	payload: string;
	created_at: string;
};

let db: DatabaseSync | null = null;

function openSeoMapDb(): DatabaseSync {
	if (db) return db;
	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS seo_content_maps (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			payload TEXT NOT NULL DEFAULT '{}',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS seo_content_maps_created_at_idx
			ON seo_content_maps (created_at DESC);
	`);
	return db;
}

function parseJson<T>(value: string | null, fallback: T): T {
	try {
		return value ? (JSON.parse(value) as T) : fallback;
	} catch {
		return fallback;
	}
}

function mapFromRow(row: SeoContentMapRow): SeoContentMap {
	return {
		id: row.id,
		title: row.title,
		payload: parseJson<SeoContentMapPayload>(row.payload, {
			generated_at: "",
			seed_theme: "",
			target_region: "",
			service_focus: "",
			summary: "",
			context_sources: [],
			clusters: [],
			keywords: [],
			mindmap: {},
		}),
		created_at: row.created_at,
	};
}

function cleanText(value: unknown, max = 180): string {
	return String(value || "").replace(/\s+/g, " ").trim().slice(0, max);
}

function titleCase(value: string): string {
	return value.replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function slug(value: string): string {
	return cleanText(value, 100).toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

function unique(values: string[]): string[] {
	return [...new Set(values.map((value) => cleanText(value, 140)).filter(Boolean))];
}

function contextTopics(profile: BusinessProfile, seedTheme = "", serviceFocus = ""): string[] {
	const website = getLatestWebsiteContext();
	const research = getLatestResearchJob()?.brief;
	const researchAngles = Object.values(research?.sections || {}).flatMap((section) => section.items || []);
	return unique([
		serviceFocus,
		seedTheme,
		...textToPoints(profile.key_services || ""),
		...textToPoints(profile.offer_summary || ""),
		...textToPoints(profile.differentiation || ""),
		...textToPoints(website?.services || ""),
		...textToPoints(website?.content_themes || ""),
		...researchAngles.slice(0, 8),
	]).slice(0, 8);
}

function audienceSegments(profile: BusinessProfile): string[] {
	const personas = getPersonas().map((persona) => persona.role || persona.name).filter(Boolean);
	return unique([
		...textToPoints(profile.target_segments || ""),
		...textToPoints(profile.ideal_customer_profile || ""),
		...textToPoints(profile.best_fit_customers || ""),
		...personas,
	]).slice(0, 6);
}

function scoreKeyword(phrase: string): number {
	const lower = phrase.toLowerCase();
	let score = 28;
	if (/\b(hire|book|get|quote|consultation|appointment|contact|near me|company|agency|service|services|provider|partner|specialist|consultant)\b/.test(lower)) score += 42;
	if (/\b(price|pricing|cost|packages|rates|proposal|audit)\b/.test(lower)) score += 18;
	if (/\b(best|top|compare|comparison|reviews|alternatives|vs|examples|case study|case studies)\b/.test(lower)) score += 25;
	if (/\b(how|what|why|guide|ideas|tips|checklist|template|meaning|learn)\b/.test(lower)) score -= 10;
	if (/\b(south africa|cape town|johannesburg|durban|pretoria|near me|local)\b/.test(lower)) score += 8;
	if (lower.length > 80) score -= 4;
	return Math.max(5, Math.min(98, score));
}

function intentStage(score: number, phrase: string): SeoIntentStage {
	const lower = phrase.toLowerCase();
	if (score >= 78) return "ready_to_work";
	if (score >= 58) return "comparing";
	if (/\b(problem|mistake|why|signs|need|improve)\b/.test(lower)) return "problem_aware";
	return "learning";
}

function intentLabel(stage: SeoIntentStage): string {
	if (stage === "ready_to_work") return "Transactional: ready to work with the company";
	if (stage === "comparing") return "Commercial: comparing options";
	if (stage === "problem_aware") return "Problem aware: understands pain";
	return "Informational: new to the topic";
}

function contentType(stage: SeoIntentStage, phrase: string): string {
	const lower = phrase.toLowerCase();
	if (stage === "ready_to_work") return /\b(price|pricing|cost|packages)\b/.test(lower) ? "Pricing or offer landing page" : "Service landing page";
	if (stage === "comparing") return /\b(vs|alternatives|compare)\b/.test(lower) ? "Comparison page" : "Commercial blog or buyer guide";
	if (stage === "problem_aware") return "Problem/solution blog";
	return "Educational blog or FAQ";
}

function pageForKeyword(stage: SeoIntentStage, topic: string, phrase: string): string {
	if (stage === "ready_to_work") return `/services/${slug(topic) || "service"}/`;
	if (stage === "comparing") return `/resources/${slug(phrase) || "buyer-guide"}/`;
	return `/blog/${slug(phrase) || "seo-article"}/`;
}

function keywordTemplates(topic: string, audience: string, region: string): string[] {
	const base = topic.toLowerCase();
	const who = audience ? audience.toLowerCase() : "businesses";
	const where = region ? ` ${region}` : "";
	return [
		`what is ${base}`,
		`how ${who} can improve ${base}`,
		`${base} guide for ${who}`,
		`${base} checklist`,
		`signs you need help with ${base}`,
		`${base} mistakes to avoid`,
		`best ${base} services${where}`,
		`${base} agency for ${who}${where}`,
		`${base} consultant${where}`,
		`${base} pricing`,
		`hire ${base} specialist${where}`,
		`book ${base} consultation`,
		`${base} company for ${who}`,
		`${base} audit`,
	];
}

function buildKeyword(topic: string, audience: string, region: string, phrase: string, clusterId: string): SeoKeywordPhrase {
	const score = scoreKeyword(phrase);
	const stage = intentStage(score, phrase);
	const page = pageForKeyword(stage, topic, phrase);
	return {
		id: randomUUID(),
		phrase,
		cluster_id: clusterId,
		cluster_label: topic,
		intent_stage: stage,
		intent_label: intentLabel(stage),
		transactional_intent_score: score,
		funnel_stage: stage === "ready_to_work" ? "Bottom funnel" : stage === "comparing" ? "Middle funnel" : stage === "problem_aware" ? "Middle/top funnel" : "Top funnel",
		audience,
		content_type: contentType(stage, phrase),
		recommended_page: page,
		recommended_title: titleCase(phrase),
		cta: stage === "ready_to_work" ? "Book a consultation or request an audit" : stage === "comparing" ? "Compare options and request a review" : "Read the guide and save the checklist",
		rationale: stage === "ready_to_work"
			? "Contains buying language that suggests the searcher is close to choosing a provider."
			: stage === "comparing"
				? "Shows evaluation intent and should help the buyer compare approaches."
				: "Builds topical trust with people who are still learning or diagnosing the problem.",
		priority: Math.round(score * 0.75 + (stage === "ready_to_work" ? 20 : stage === "comparing" ? 12 : 4)),
	};
}

function buildCluster(topic: string, audiences: string[], region: string): SeoContentCluster {
	const id = slug(topic) || randomUUID();
	const audience = audiences[0] || "best-fit buyers";
	const keywords = unique(audiences.slice(0, 3).flatMap((segment) => keywordTemplates(topic, segment, region)))
		.map((phrase) => buildKeyword(topic, audience, region, phrase, id))
		.sort((a, b) => b.transactional_intent_score - a.transactional_intent_score);
	const byStage = (stage: SeoIntentStage) => keywords.filter((keyword) => keyword.intent_stage === stage);
	return {
		id,
		label: topic,
		pillar_title: titleCase(`${topic} content hub`),
		commercial_angle: `Use educational content to build trust, then route ready-to-work searches to a focused ${topic} service page.`,
		keywords,
		content_plan: [
			{
				type: "Pillar page",
				title: titleCase(`${topic} for ${audience}`),
				intent: "Full funnel",
				primary_keyword: byStage("ready_to_work")[0]?.phrase || keywords[0]?.phrase || topic,
				supporting_keywords: keywords.slice(1, 5).map((keyword) => keyword.phrase),
				cta: "Request a review",
			},
			{
				type: "Comparison/buyer guide",
				title: titleCase(`${topic} options compared`),
				intent: "Commercial investigation",
				primary_keyword: byStage("comparing")[0]?.phrase || keywords[1]?.phrase || topic,
				supporting_keywords: byStage("comparing").slice(1, 5).map((keyword) => keyword.phrase),
				cta: "Compare approaches",
			},
			{
				type: "Educational blog cluster",
				title: titleCase(`${topic} checklist and mistakes to avoid`),
				intent: "Learning and problem aware",
				primary_keyword: byStage("learning")[0]?.phrase || byStage("problem_aware")[0]?.phrase || keywords[2]?.phrase || topic,
				supporting_keywords: [...byStage("learning"), ...byStage("problem_aware")].slice(1, 6).map((keyword) => keyword.phrase),
				cta: "Read the guide",
			},
		],
	};
}

function mindmapForPayload(title: string, clusters: SeoContentCluster[]): JsonRecord {
	return {
		label: title,
		children: clusters.map((cluster) => ({
			label: cluster.label,
			children: [
				{ label: "Ready to work", children: cluster.keywords.filter((keyword) => keyword.intent_stage === "ready_to_work").slice(0, 5).map((keyword) => ({ label: keyword.phrase, score: keyword.transactional_intent_score })) },
				{ label: "Comparing", children: cluster.keywords.filter((keyword) => keyword.intent_stage === "comparing").slice(0, 5).map((keyword) => ({ label: keyword.phrase, score: keyword.transactional_intent_score })) },
				{ label: "Learning", children: cluster.keywords.filter((keyword) => keyword.intent_stage === "learning" || keyword.intent_stage === "problem_aware").slice(0, 5).map((keyword) => ({ label: keyword.phrase, score: keyword.transactional_intent_score })) },
			],
		})),
	};
}

export function generateSeoContentMap(input: { seed_theme?: unknown; target_region?: unknown; service_focus?: unknown } = {}): SeoContentMap {
	const profile = getBusinessProfile();
	const region = cleanText(input.target_region, 80) || profile.target_region || "";
	const seedTheme = cleanText(input.seed_theme, 120) || profile.industry || "SEO content plan";
	const serviceFocus = cleanText(input.service_focus, 140);
	const topics = contextTopics(profile, seedTheme, serviceFocus);
	const audiences = audienceSegments(profile);
	const clusters = topics.slice(0, 6).map((topic) => buildCluster(topic, audiences, region));
	const keywords = clusters.flatMap((cluster) => cluster.keywords).sort((a, b) => b.transactional_intent_score - a.transactional_intent_score);
	const title = `${profile.business_name || "Business"} SEO Content Map`;
	const contextSources = [
		"Business Context",
		getLatestWebsiteContext() ? "Website Context" : "",
		getLatestResearchJob()?.brief ? "Research Brief" : "",
		getPersonas().length ? "Personas" : "",
	].filter(Boolean);
	const payload: SeoContentMapPayload = {
		generated_at: new Date().toISOString(),
		seed_theme: seedTheme,
		target_region: region,
		service_focus: serviceFocus,
		summary: `Mapped ${keywords.length} keyword phrases across ${clusters.length} topic clusters, sorted by transactional intent so content can cover new visitors, comparing buyers, and people ready to work with the company.`,
		context_sources: contextSources,
		clusters,
		keywords,
		mindmap: mindmapForPayload(title, clusters),
	};
	const id = randomUUID();
	openSeoMapDb().prepare("INSERT INTO seo_content_maps (id, title, payload) VALUES (?, ?, ?)").run(id, title, JSON.stringify(payload));
	const row = openSeoMapDb().prepare("SELECT * FROM seo_content_maps WHERE id = ?").get(id) as SeoContentMapRow;
	return mapFromRow(row);
}

export function getSeoContentMaps(limit = 12): SeoContentMap[] {
	const rows = openSeoMapDb()
		.prepare("SELECT * FROM seo_content_maps ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(50, limit))) as SeoContentMapRow[];
	return rows.map(mapFromRow);
}

export function getLatestSeoContentMap(): SeoContentMap | null {
	return getSeoContentMaps(1)[0] || null;
}
