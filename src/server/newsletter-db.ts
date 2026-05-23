import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { textToPoints, type BusinessProfile } from "../data/bdlp";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { getFreshNewsItems } from "./news-db";
import { generatePersonaDraft, getPersona, getPersonas, type Persona } from "./persona-db";
import { getLatestResearchJob, type ResearchBrief } from "./research-db";
import { scoreContentQuality } from "./human-voice-score";

export type NewsletterBlock = {
	type: string;
	label: string;
	icon: string;
	tone: string;
	fields: Record<string, string>;
};

export type NewsletterState = {
	version: 2;
	settings: {
		color: string;
		font: string;
		size: "small" | "medium" | "large";
		sections: Record<string, boolean>;
	};
	items: NewsletterBlock[];
};

export type NewsletterDraft = {
	id: string;
	title: string;
	body: string;
	status: "draft" | "review" | "approved" | "sending" | "published" | "failed";
	scheduled_at: string;
	persona_id: string;
	campaign: string;
	ai_model: string;
	newsletter_template_id: string;
	builder_state: NewsletterState | null;
	source_research_job_id: string;
	source_references: string;
	source_reference_data: string;
	human_voice_score: number;
	human_voice_warnings: string;
	publish_readiness_score: number;
	approval_warnings: string;
	image_prompt: string;
	image_media_asset_id: string;
	image_url: string;
	image_generation_status: "none" | "queued" | "running" | "complete" | "blocked" | "failed";
	image_generation_error: string;
	created_at: string;
	updated_at: string;
};

export type NewsletterTemplate = {
	id: string;
	title: string;
	body: string;
	builder_state: NewsletterState | null;
	created_at: string;
	updated_at: string;
};

type DraftRow = Omit<NewsletterDraft, "builder_state"> & { builder_state: string | null };
type TemplateRow = Omit<NewsletterTemplate, "builder_state"> & { builder_state: string | null };

let db: DatabaseSync | null = null;

const defaultSections = {
	hero: true,
	heroCompact: true,
	intro: true,
	story: true,
	feature: true,
	recentNews: true,
	tips: true,
	checklist: true,
	columns: true,
	quote: true,
	referral: true,
	sourceReferences: true,
	divider: true,
	cta: true,
	footer: true,
	customText: true,
	customList: true,
};

function ensureColumn(database: DatabaseSync, table: string, name: string, definition: string): void {
	const rows = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
	if (rows.some((row) => row.name === name)) return;
	database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition};`);
}

function openNewsletterDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS newsletter_drafts (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'review',
			scheduled_at TEXT NOT NULL DEFAULT '',
			persona_id TEXT NOT NULL DEFAULT '',
			campaign TEXT NOT NULL DEFAULT '',
			ai_model TEXT NOT NULL DEFAULT '',
			newsletter_template_id TEXT NOT NULL DEFAULT '',
			builder_state TEXT,
			source_research_job_id TEXT NOT NULL DEFAULT '',
			source_references TEXT NOT NULL DEFAULT '',
			source_reference_data TEXT NOT NULL DEFAULT '',
			human_voice_score INTEGER NOT NULL DEFAULT 0,
			human_voice_warnings TEXT NOT NULL DEFAULT '',
			publish_readiness_score INTEGER NOT NULL DEFAULT 0,
			approval_warnings TEXT NOT NULL DEFAULT '',
			image_prompt TEXT NOT NULL DEFAULT '',
			image_media_asset_id TEXT NOT NULL DEFAULT '',
			image_url TEXT NOT NULL DEFAULT '',
			image_generation_status TEXT NOT NULL DEFAULT 'none',
			image_generation_error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS newsletter_drafts_updated_at_idx
			ON newsletter_drafts (updated_at DESC);

		CREATE TABLE IF NOT EXISTS newsletter_templates (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			builder_state TEXT,
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS newsletter_templates_updated_at_idx
			ON newsletter_templates (updated_at DESC);
	`);
	ensureColumn(db, "newsletter_drafts", "source_references", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "source_reference_data", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "human_voice_score", "INTEGER NOT NULL DEFAULT 0");
	ensureColumn(db, "newsletter_drafts", "human_voice_warnings", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "publish_readiness_score", "INTEGER NOT NULL DEFAULT 0");
	ensureColumn(db, "newsletter_drafts", "approval_warnings", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "image_prompt", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "image_media_asset_id", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "image_url", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "newsletter_drafts", "image_generation_status", "TEXT NOT NULL DEFAULT 'none'");
	ensureColumn(db, "newsletter_drafts", "image_generation_error", "TEXT NOT NULL DEFAULT ''");

	return db;
}

function escapeHtml(value: unknown): string {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function normalizeColor(value: unknown, fallback = "#db6c26"): string {
	const raw = String(value || "").trim();
	return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}

function normalizeFont(value: unknown): string {
	const font = String(value || "Arial").replace(/[^a-zA-Z0-9\s-]/g, "").trim();
	return font || "Arial";
}

function normalizeStatus(value: unknown): NewsletterDraft["status"] {
	const status = String(value || "review").trim();
	return ["draft", "review", "approved", "sending", "published", "failed"].includes(status)
		? (status as NewsletterDraft["status"])
		: "review";
}

function normalizeImageStatus(value: unknown): NewsletterDraft["image_generation_status"] {
	const status = String(value || "none").trim();
	return ["none", "queued", "running", "complete", "blocked", "failed"].includes(status)
		? (status as NewsletterDraft["image_generation_status"])
		: "none";
}

function normalizeSchedule(value: unknown): string {
	const raw = String(value || "").trim().replace("T", " ");
	if (!raw) return "";
	const withSeconds = raw.length === 16 ? `${raw}:00` : raw;
	return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(withSeconds) ? withSeconds : "";
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function normalizeScore(value: unknown): number {
	return Math.max(0, Math.min(100, Number.parseInt(String(value || "0"), 10) || 0));
}

function parseState(value: unknown): NewsletterState | null {
	if (!value) return null;
	const raw = typeof value === "string" ? value : JSON.stringify(value);

	try {
		const parsed = JSON.parse(raw) as Partial<NewsletterState>;
		if (!parsed || !Array.isArray(parsed.items)) return null;

		return {
			version: 2,
			settings: {
				color: normalizeColor(parsed.settings?.color),
				font: normalizeFont(parsed.settings?.font),
				size: ["small", "medium", "large"].includes(String(parsed.settings?.size))
					? (parsed.settings?.size as NewsletterState["settings"]["size"])
					: "small",
				sections: {
					...defaultSections,
					...(parsed.settings?.sections || {}),
				},
			},
			items: parsed.items.map((item) => ({
				type: String(item.type || "customText"),
				label: String(item.label || "Section"),
				icon: String(item.icon || "S"),
				tone: String(item.tone || "plain"),
				fields: Object.fromEntries(
					Object.entries(item.fields || {}).map(([key, fieldValue]) => [key, String(fieldValue ?? "")]),
				),
			})),
		};
	} catch {
		return null;
	}
}

function stateJson(state: NewsletterState | null): string | null {
	return state ? JSON.stringify(state) : null;
}

function draftFromRow(row: DraftRow): NewsletterDraft {
	return {
		...row,
		status: normalizeStatus(row.status),
		image_generation_status: normalizeImageStatus(row.image_generation_status),
		builder_state: parseState(row.builder_state),
	};
}

function templateFromRow(row: TemplateRow): NewsletterTemplate {
	return {
		...row,
		builder_state: parseState(row.builder_state),
	};
}

function sectionItems(brief: ResearchBrief | null, sectionId: string): string[] {
	const section = brief?.sections?.[sectionId];
	if (!section?.items) return [];
	return section.items.map((item) => String(item || "").trim()).filter(Boolean);
}

function firstPoint(value: string, fallback: string): string {
	return textToPoints(value)[0] || fallback;
}

function lineAt(items: string[], index: number, fallback: string): string {
	return items[index] || fallback;
}

function shortText(value: string, maxWords: number): string {
	const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function selectedPersona(personaId = ""): Persona {
	return (personaId && getPersona(personaId)) || getPersonas()[0] || generatePersonaDraft("primary-buyer");
}

function block(type: string, label: string, icon: string, tone: string, fields: Record<string, string>): NewsletterBlock {
	return { type, label, icon, tone, fields };
}

function mailtoReferralUrl(businessName: string): string {
	const subject = encodeURIComponent(`Thought this ${businessName} update might help`);
	const body = encodeURIComponent(`I thought this update from ${businessName} might be useful for you.`);
	return `mailto:?subject=${subject}&body=${body}`;
}

export function buildDefaultNewsletterState(personaId = "", campaign = ""): NewsletterState {
	const profile = getBusinessProfile();
	const latestJob = getLatestResearchJob();
	const brief = latestJob?.brief ?? null;
	const persona = selectedPersona(personaId);
	const businessName = profile.business_name || "Your Business";
	const industry = profile.industry || "your market";
	const region = profile.target_region || "your service area";
	const audience = firstPoint(profile.target_segments, "your clients");
	const theme = campaign || "Monthly market note";
	const pains = sectionItems(brief, "pains-triggers");
	const gaps = sectionItems(brief, "market-gaps");
	const angles = sectionItems(brief, "messaging-angles");
	const ux = sectionItems(brief, "ux-expectations");
	const scorecard = sectionItems(brief, "priority-scorecard");
	const proof = sectionItems(brief, "proof-and-objection-bank");
	const news = getFreshNewsItems(3);
	const personaGoals = textToPoints(persona.goals);
	const personaPains = textToPoints(persona.pain_points);
	const personaDecision = textToPoints(persona.decision_factors);

	return {
		version: 2,
		settings: {
			color: normalizeColor(profile.brand_primary, "#db6c26"),
			font: "Arial",
			size: "small",
			sections: { ...defaultSections },
		},
		items: [
			block("hero", "Hero", "H", "hero", {
				eyebrow: theme,
				title: `What ${shortText(audience, 7)} should know this month`,
				body: `A practical update from ${businessName} on the shifts, risks, and opportunities showing up in ${industry} right now.`,
				button: "Talk through this",
				url: "#",
			}),
			block("intro", "Intro Note", "I", "plain", {
				title: `Hi ${persona.name ? persona.name.split(/\s+/)[0].replace(/^Dr\.$/, "") : "there"},`,
				body: `This issue is written for ${persona.role || "the buyer"}: one useful business insight, a few research signals, and practical next steps for teams watching ${industry}.`,
			}),
			block("feature", "Feature", "F", "feature", {
				kicker: "Main insight",
				title: "The useful pattern behind the noise",
				body: lineAt(
					angles,
					0,
					"Buyers are responding to clearer proof, faster answers, and service providers who can explain the business impact without turning every message into a sales pitch.",
				),
				note: lineAt(
					gaps,
					0,
					"Use this section to turn business context into a single editorial point before the research roundup.",
				),
			}),
			block("recentNews", "Research Signals", "N", "news", {
				title: news.length ? "Industry signals worth watching" : "Signals from the latest research brief",
				intro: "A few patterns worth watching, with quick context on why they matter.",
				news1Title: news[0]?.title || "Buyer pressure",
				news1Source: news[0]?.source || "Persona Builder",
				news1Summary: news[0]?.summary || news[0]?.angle || lineAt(personaPains, 0, lineAt(pains, 0, "Buyers are cautious when proof, process, and next steps feel vague.")),
				news1Url: news[0]?.url || "#",
				news2Title: news[1]?.title || "Market gap",
				news2Source: news[1]?.source || "Business Info Scraper",
				news2Summary: news[1]?.summary || news[1]?.angle || lineAt(gaps, 1, lineAt(ux, 0, "There is room to make comparison easier with plain language and trust signals.")),
				news2Url: news[1]?.url || "#",
				news3Title: news[2]?.title || "Decision logic",
				news3Source: news[2]?.source || "Persona Library",
				news3Summary: news[2]?.summary || news[2]?.angle || lineAt(personaDecision, 0, lineAt(scorecard, 0, "Score opportunities by fit, visible evidence, decision clarity, and contact quality.")),
				news3Url: news[2]?.url || "#",
			}),
			block("quote", "Human Note", "Q", "quote", {
				body: `A useful newsletter should sound like a professional opinion with proof behind it, not a sales blast. Verify any claims before sending.`,
				source: `${businessName} review note`,
			}),
			block("tips", "Tips", "3", "plain", {
				title: "Three practical moves for this month",
				item1: lineAt(scorecard, 0, "Turn one research signal into a plain-language client explainer."),
				item2: lineAt(proof, 0, "Add one proof point before every call to action."),
				item3: lineAt(personaGoals, 0, "Keep the next step specific enough that a busy reader can act on it."),
			}),
			block("referral", "Referral", "R", "referral", {
				title: "Know someone this could help?",
				body: `If a colleague is trying to make ${shortText(industry, 8)} clearer and more useful, feel free to forward this issue.`,
				button: "Share this newsletter",
				url: mailtoReferralUrl(businessName),
			}),
			block("sourceReferences", "Sources", "S", "sources", {
				title: "Sources and review notes",
				intro: "This issue uses saved Business Context, research notes, persona insights, and recent industry signals. Review source links before sending.",
				source1: news[0]?.url ? `${news[0].title} - ${news[0].url}` : "Saved Business Context and latest research brief",
				source2: news[1]?.url ? `${news[1].title} - ${news[1].url}` : "Persona Builder and Website Context",
				source3: news[2]?.url ? `${news[2].title} - ${news[2].url}` : "Human approval checklist before send",
			}),
			block("cta", "CTA", "C", "cta", {
				title: "Want help turning this into action?",
				body: `Invite the reader into one clear next step connected to ${shortText(profile.offer_summary || "the offer", 22)}.`,
				button: "Book a short review",
				url: "#",
			}),
			block("footer", "Footer", "FT", "footer", {
				business: businessName,
				address: region,
				unsubscribe: "You are receiving this because you asked for useful business updates.",
				url: "#",
			}),
		],
	};
}

function sourceReferenceHtml(source: string): string {
	const clean = String(source || "").trim();
	const match = clean.match(/https?:\/\/[^\s<]+/i);
	if (!match) return `<li>${escapeHtml(clean)}</li>`;

	const url = match[0].replace(/[),.]+$/, "");
	const label = clean.replace(match[0], "").replace(/[-:|\s]+$/g, "").trim() || url;
	return `<li><a href="${escapeHtml(url)}">${escapeHtml(label)}</a></li>`;
}

function publicSourceUrl(value: unknown): string {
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

function newsletterNewsArticle(title: unknown, source: unknown, summary: unknown, url: unknown): string {
	const href = publicSourceUrl(url);
	const link = href ? `<a href="${escapeHtml(href)}">Read source</a>` : "";
	return `<article><strong>${escapeHtml(title)}</strong><small>${escapeHtml(source)}</small><p>${escapeHtml(summary)}</p>${link}</article>`;
}

function blockHtml(item: NewsletterBlock): string {
	const fields = item.fields || {};

	if (item.type === "hero" || item.type === "heroCompact") {
		return `<section class="newsletter-hero ${escapeHtml(item.tone)}"><p class="newsletter-eyebrow">${escapeHtml(fields.eyebrow)}</p><h1>${escapeHtml(fields.title)}</h1><p>${escapeHtml(fields.body)}</p><a class="button" href="${escapeHtml(fields.url)}">${escapeHtml(fields.button)}</a></section>`;
	}

	if (item.type === "intro" || item.type === "story" || item.type === "customText") {
		return `<section class="newsletter-section"><h2>${escapeHtml(fields.title)}</h2><p>${escapeHtml(fields.body)}</p></section>`;
	}

	if (item.type === "feature") {
		return `<section class="newsletter-feature"><p class="newsletter-eyebrow">${escapeHtml(fields.kicker)}</p><h2>${escapeHtml(fields.title)}</h2><p>${escapeHtml(fields.body)}</p><p class="newsletter-note">${escapeHtml(fields.note)}</p></section>`;
	}

	if (item.type === "recentNews") {
		return `<section class="newsletter-news"><h2>${escapeHtml(fields.title)}</h2><p>${escapeHtml(fields.intro)}</p>${newsletterNewsArticle(fields.news1Title, fields.news1Source, fields.news1Summary, fields.news1Url)}${newsletterNewsArticle(fields.news2Title, fields.news2Source, fields.news2Summary, fields.news2Url)}${newsletterNewsArticle(fields.news3Title, fields.news3Source, fields.news3Summary, fields.news3Url)}</section>`;
	}

	if (item.type === "tips" || item.type === "customList") {
		return `<section class="newsletter-section"><h2>${escapeHtml(fields.title)}</h2><ul><li>${escapeHtml(fields.item1)}</li><li>${escapeHtml(fields.item2)}</li><li>${escapeHtml(fields.item3)}</li></ul></section>`;
	}

	if (item.type === "checklist") {
		return `<section class="newsletter-section"><h2>${escapeHtml(fields.title)}</h2><ul class="newsletter-checklist"><li>${escapeHtml(fields.item1)}</li><li>${escapeHtml(fields.item2)}</li><li>${escapeHtml(fields.item3)}</li><li>${escapeHtml(fields.item4)}</li></ul></section>`;
	}

	if (item.type === "columns") {
		return `<section class="newsletter-columns"><h2>${escapeHtml(fields.title)}</h2><div><article><h3>${escapeHtml(fields.leftTitle)}</h3><p>${escapeHtml(fields.leftBody)}</p></article><article><h3>${escapeHtml(fields.rightTitle)}</h3><p>${escapeHtml(fields.rightBody)}</p></article></div></section>`;
	}

	if (item.type === "quote") {
		return `<section class="newsletter-quote"><p>&ldquo;${escapeHtml(fields.body)}&rdquo;</p><small>${escapeHtml(fields.source)}</small></section>`;
	}

	if (item.type === "referral") {
		return `<section class="newsletter-referral"><h2>${escapeHtml(fields.title)}</h2><p>${escapeHtml(fields.body)}</p><a class="button" href="${escapeHtml(fields.url)}">${escapeHtml(fields.button)}</a></section>`;
	}

	if (item.type === "sourceReferences") {
		const sources = [fields.source1, fields.source2, fields.source3].filter(Boolean);
		return `<section class="newsletter-sources"><h2>${escapeHtml(fields.title)}</h2><p>${escapeHtml(fields.intro)}</p><ul>${sources.map(sourceReferenceHtml).join("")}</ul></section>`;
	}

	if (item.type === "divider") {
		return `<section class="newsletter-divider"><span>${escapeHtml(fields.label)}</span></section>`;
	}

	if (item.type === "footer") {
		return `<footer class="newsletter-footer"><strong>${escapeHtml(fields.business)}</strong><p>${escapeHtml(fields.address)}</p><p>${escapeHtml(fields.unsubscribe)} <a href="${escapeHtml(fields.url)}">Manage preferences</a></p></footer>`;
	}

	return `<section class="newsletter-cta"><h2>${escapeHtml(fields.title)}</h2><p>${escapeHtml(fields.body)}</p><a class="button" href="${escapeHtml(fields.url)}">${escapeHtml(fields.button)}</a></section>`;
}

export function renderNewsletterHtml(state: NewsletterState): string {
	const settings = {
		...state.settings,
		color: normalizeColor(state.settings.color),
		font: normalizeFont(state.settings.font),
		sections: { ...defaultSections, ...(state.settings.sections || {}) },
	};
	const sizeMap = {
		small: { body: "15px", h1: "30px", h2: "22px" },
		medium: { body: "16px", h1: "34px", h2: "24px" },
		large: { body: "17px", h1: "38px", h2: "27px" },
	};
	const sizes = sizeMap[settings.size] || sizeMap.small;
	const visibleItems = state.items.filter((item) => settings.sections[item.type] !== false);
	const css = `<style>body{margin:0;padding:24px;background:#eef3f1}.newsletter{font-family:"${settings.font}",Arial,sans-serif;line-height:1.55;color:#17262b;max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #dfe8e3}.newsletter h1,.newsletter h2,.newsletter h3{color:#18324a;margin:0 0 12px}.newsletter h1{font-size:${sizes.h1};line-height:1.08}.newsletter h2{font-size:${sizes.h2};line-height:1.18}.newsletter h3{font-size:16px}.newsletter p,.newsletter li{font-size:${sizes.body};line-height:1.55}.newsletter p{margin:0 0 14px}.newsletter ul{margin:0;padding-left:22px}.newsletter li{margin:7px 0}.newsletter-eyebrow{font-size:12px;color:${settings.color};font-weight:700}.newsletter-hero{padding:34px 30px;background:#f8fbfa}.newsletter-hero.compact{padding:24px 30px}.newsletter-section,.newsletter-feature,.newsletter-news,.newsletter-columns,.newsletter-quote,.newsletter-referral,.newsletter-sources,.newsletter-cta,.newsletter-footer{padding:26px 30px;border-top:1px solid #e1e8e4}.newsletter-feature,.newsletter-news{background:#f7faf8}.newsletter-note{padding:12px;background:#eef4f1;border-left:4px solid ${settings.color}}.newsletter-news article{display:block;padding:16px 0;border-top:1px solid #e6ece8}.newsletter-news article:first-of-type{border-top:0;padding-top:4px}.newsletter-news strong{display:block;color:#17262b;font-size:${sizes.body};font-weight:700;line-height:1.35;margin:0 0 5px}.newsletter-news small{display:block;color:${settings.color};font-size:12px;font-weight:700;line-height:1.35;margin:0 0 8px}.newsletter-news article p{margin:0 0 10px}.newsletter-news a{color:${settings.color};font-size:13px;font-weight:700;text-decoration:none}.newsletter-columns>div{display:grid;grid-template-columns:1fr 1fr;gap:18px}.newsletter-columns article{padding:14px;border:1px solid #e1e8e4;background:#fbfdfc}.newsletter-checklist{list-style:none;padding-left:0}.newsletter-checklist li:before{content:"- ";color:${settings.color};font-weight:700}.newsletter-quote{background:#18324a;color:#fff}.newsletter-quote p{font-size:18px;line-height:1.35}.newsletter-quote small{color:#dbe8e3}.newsletter-referral{background:#f8fbfa}.newsletter-sources{background:#fbfdfc;color:#627983}.newsletter-sources p,.newsletter-sources li{font-size:13px}.newsletter-divider{text-align:center;padding:18px 30px;border-top:1px solid #e1e8e4}.newsletter-divider span{display:inline-block;font-size:12px;color:#627983}.newsletter-cta{background:#f8f1ec}.newsletter-footer{background:#f7faf8;color:#627983}.newsletter-footer p,.newsletter-footer a{font-size:12px;color:#627983}.newsletter .button{display:inline-block;background:${settings.color};color:#fff;padding:11px 16px;text-decoration:none;border-radius:4px;font-weight:700}@media(max-width:640px){body{padding:0}.newsletter{border:0}.newsletter-hero,.newsletter-section,.newsletter-feature,.newsletter-news,.newsletter-columns,.newsletter-quote,.newsletter-referral,.newsletter-sources,.newsletter-cta,.newsletter-footer{padding:22px}.newsletter-columns>div{grid-template-columns:1fr}}</style>`;

	return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${css}</head><body><div class="newsletter">${visibleItems.map(blockHtml).join("")}</div></body></html>`;
}

export function buildDefaultNewsletterDraft(personaId = "", campaign = ""): NewsletterDraft {
	const profile = getBusinessProfile();
	const latestJob = getLatestResearchJob();
	const state = buildDefaultNewsletterState(personaId, campaign);
	const persona = selectedPersona(personaId);
	const title = `${profile.business_name || "Client"} Newsletter Draft`;

	return {
		id: "",
		title,
		body: renderNewsletterHtml(state),
		status: "review",
		scheduled_at: "",
		persona_id: persona.id,
		campaign,
		ai_model: "astro:local-newsletter-generator",
		newsletter_template_id: "",
		builder_state: state,
		source_research_job_id: latestJob?.id || "",
		source_references: "",
		source_reference_data: "",
		human_voice_score: 0,
		human_voice_warnings: "",
		publish_readiness_score: 0,
		approval_warnings: "",
		image_prompt: "",
		image_media_asset_id: "",
		image_url: "",
		image_generation_status: "none",
		image_generation_error: "",
		created_at: "",
		updated_at: "",
	};
}

export function getNewsletterDrafts(limit = 30): NewsletterDraft[] {
	const rows = openNewsletterDb()
		.prepare("SELECT * FROM newsletter_drafts ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as DraftRow[];

	return rows.map(draftFromRow);
}

export function getNewsletterDraft(id: string): NewsletterDraft | null {
	const row = openNewsletterDb().prepare("SELECT * FROM newsletter_drafts WHERE id = ?").get(id) as DraftRow | undefined;
	return row ? draftFromRow(row) : null;
}

export function getNewsletterTemplates(limit = 30): NewsletterTemplate[] {
	const rows = openNewsletterDb()
		.prepare("SELECT * FROM newsletter_templates ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as TemplateRow[];

	return rows.map(templateFromRow);
}

export function saveNewsletterDraft(input: Partial<Record<keyof NewsletterDraft, unknown>>): NewsletterDraft {
	const state = parseState(input.builder_state);
	const body = trimText(input.body, 30000) || (state ? renderNewsletterHtml(state) : "");
	const id = String(input.id || "").trim() || randomUUID();
	const title = trimText(input.title, 180) || "Untitled newsletter draft";
	const quality = scoreContentQuality({ title, body, channel: "newsletter" });
	let status = normalizeStatus(input.status);
	const approvalWarnings = input.approval_warnings === undefined
		? [...quality.blockers, ...quality.warnings].join("\n")
		: trimText(input.approval_warnings, 3000);
	if (status === "approved" && quality.blockers.length > 0) {
		status = "review";
	}
	const draft = {
		id,
		title,
		body,
		status,
		scheduled_at: normalizeSchedule(input.scheduled_at),
		persona_id: trimText(input.persona_id, 80),
		campaign: trimText(input.campaign, 180),
		ai_model: trimText(input.ai_model, 120) || "astro:manual-newsletter-builder",
		newsletter_template_id: trimText(input.newsletter_template_id, 80),
		builder_state: state,
		source_research_job_id: trimText(input.source_research_job_id, 80) || getLatestResearchJob()?.id || "",
		source_references: trimText(input.source_references, 6000),
		source_reference_data: trimText(input.source_reference_data, 12000),
		human_voice_score: input.human_voice_score === undefined ? quality.human_voice.score : normalizeScore(input.human_voice_score),
		human_voice_warnings: input.human_voice_warnings === undefined ? quality.human_voice.warnings.join("\n") : trimText(input.human_voice_warnings, 3000),
		publish_readiness_score: input.publish_readiness_score === undefined ? quality.score : normalizeScore(input.publish_readiness_score),
		approval_warnings: approvalWarnings,
		image_prompt: trimText(input.image_prompt, 4000),
		image_media_asset_id: trimText(input.image_media_asset_id, 80),
		image_url: trimText(input.image_url, 1000),
		image_generation_status: normalizeImageStatus(input.image_generation_status),
		image_generation_error: trimText(input.image_generation_error, 1000),
	};

	openNewsletterDb().prepare(`
		INSERT INTO newsletter_drafts (
			id,
			title,
			body,
			status,
			scheduled_at,
			persona_id,
			campaign,
			ai_model,
			newsletter_template_id,
			builder_state,
			source_research_job_id,
			source_references,
			source_reference_data,
			human_voice_score,
			human_voice_warnings,
			publish_readiness_score,
			approval_warnings,
			image_prompt,
			image_media_asset_id,
			image_url,
			image_generation_status,
			image_generation_error,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			title = excluded.title,
			body = excluded.body,
			status = excluded.status,
			scheduled_at = excluded.scheduled_at,
			persona_id = excluded.persona_id,
			campaign = excluded.campaign,
			ai_model = excluded.ai_model,
			newsletter_template_id = excluded.newsletter_template_id,
			builder_state = excluded.builder_state,
			source_research_job_id = excluded.source_research_job_id,
			source_references = excluded.source_references,
			source_reference_data = excluded.source_reference_data,
			human_voice_score = excluded.human_voice_score,
			human_voice_warnings = excluded.human_voice_warnings,
			publish_readiness_score = excluded.publish_readiness_score,
			approval_warnings = excluded.approval_warnings,
			image_prompt = excluded.image_prompt,
			image_media_asset_id = excluded.image_media_asset_id,
			image_url = excluded.image_url,
			image_generation_status = excluded.image_generation_status,
			image_generation_error = excluded.image_generation_error,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		draft.id,
		draft.title,
		draft.body,
		draft.status,
		draft.scheduled_at,
		draft.persona_id,
		draft.campaign,
		draft.ai_model,
		draft.newsletter_template_id,
		stateJson(draft.builder_state),
		draft.source_research_job_id,
		draft.source_references,
		draft.source_reference_data,
		draft.human_voice_score,
		draft.human_voice_warnings,
		draft.publish_readiness_score,
		draft.approval_warnings,
		draft.image_prompt,
		draft.image_media_asset_id,
		draft.image_url,
		draft.image_generation_status,
		draft.image_generation_error,
	);

	const saved = openNewsletterDb().prepare("SELECT * FROM newsletter_drafts WHERE id = ?").get(draft.id) as DraftRow | undefined;
	if (!saved) throw new Error("Newsletter draft could not be saved.");
	return draftFromRow(saved);
}

export function updateNewsletterDraft(
	id: string,
	input: Partial<Record<keyof NewsletterDraft, unknown>>,
): NewsletterDraft {
	const existing = getNewsletterDraft(id);
	if (!existing) throw new Error("Newsletter draft not found.");

	return saveNewsletterDraft({
		...existing,
		...input,
		id: existing.id,
		builder_state: input.builder_state === undefined ? existing.builder_state : input.builder_state,
	});
}

export function updateNewsletterDraftStatus(id: string, status: unknown): NewsletterDraft {
	return updateNewsletterDraft(id, {
		status: normalizeStatus(status),
	});
}

export function saveNewsletterTemplate(input: Partial<Record<keyof NewsletterTemplate, unknown>>): NewsletterTemplate {
	const state = parseState(input.builder_state);
	const body = trimText(input.body, 30000) || (state ? renderNewsletterHtml(state) : "");
	const id = String(input.id || "").trim() || randomUUID();
	const title = trimText(input.title, 180) || "Newsletter Layout Template";

	openNewsletterDb().prepare(`
		INSERT INTO newsletter_templates (
			id,
			title,
			body,
			builder_state,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			title = excluded.title,
			body = excluded.body,
			builder_state = excluded.builder_state,
			updated_at = CURRENT_TIMESTAMP
	`).run(id, title, body, stateJson(state));

	const saved = openNewsletterDb().prepare("SELECT * FROM newsletter_templates WHERE id = ?").get(id) as
		| TemplateRow
		| undefined;
	if (!saved) throw new Error("Newsletter template could not be saved.");
	return templateFromRow(saved);
}

export function deleteNewsletterDraft(id: string): boolean {
	const result = openNewsletterDb().prepare("DELETE FROM newsletter_drafts WHERE id = ?").run(id);
	return result.changes > 0;
}

export function deleteNewsletterTemplate(id: string): boolean {
	const result = openNewsletterDb().prepare("DELETE FROM newsletter_templates WHERE id = ?").run(id);
	return result.changes > 0;
}
