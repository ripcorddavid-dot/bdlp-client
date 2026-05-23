import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
	contextQualityReport,
	demoProfile,
	textToPoints,
	type BusinessProfile,
	type ContextQualityReport,
} from "../data/bdlp";
import { getBusinessProfile, getBusinessProfileDbPath, sanitizeBusinessProfile } from "./business-profile-db";
import { getServerEnv } from "./env";
import { getMediaAssetsByIds, mediaAssetTextExcerpt } from "./media-db";

type JsonRecord = Record<string, unknown>;

export type ResearchStage = {
	progress: number;
	label: string;
};

export type ResearchCitation = {
	label: string;
	url: string;
	type: string;
};

export type ResearchCompetitor = {
	name: string;
	url: string;
	source: string;
	snippet: string;
	strengths?: string;
	gaps?: string;
	evidence?: string;
	benchmark?: Record<string, string>;
};

export type ResearchPayload = {
	job_id: string;
	profile: BusinessProfile;
	context_quality: ContextQualityReport;
	context_version: {
		label: string;
		hash: string;
	};
	lead_criteria: {
		segments: string[];
		territories: string[];
		channels: string[];
		taxonomy: string[];
		triggers: string[];
		qualification_rules: string[];
		disqualification_rules: string[];
	};
	files: Array<{
		id: string;
		name: string;
		url: string;
		text: string;
		note: string;
	}>;
	competitors: ResearchCompetitor[];
	search_queries: string[];
	created_at: string;
};

export type ResearchSection = {
	title: string;
	items?: string[];
	competitors?: ResearchCompetitor[];
	citations?: ResearchCitation[];
	queries?: string[];
	files?: Array<{
		title: string;
		body: string;
	}>;
};

export type ResearchBrief = {
	generated_at: string;
	method: string;
	business: string;
	industry: string;
	region: string;
	sections: Record<string, ResearchSection>;
};

export type ResearchJob = {
	id: string;
	title: string;
	status: "queued" | "running" | "complete" | "failed";
	progress: number;
	stage: string;
	profile_snapshot: BusinessProfile;
	payload: ResearchPayload | null;
	brief: ResearchBrief | null;
	method: string;
	error: string;
	created_at: string;
	updated_at: string;
	completed_at: string | null;
};

type ResearchJobRow = {
	id: string;
	title: string;
	status: ResearchJob["status"];
	progress: number;
	stage: string;
	profile_snapshot: string;
	payload: string | null;
	brief: string | null;
	method: string | null;
	error: string | null;
	created_at: string;
	updated_at: string;
	completed_at: string | null;
};

export const researchStages: ResearchStage[] = [
	{ progress: 10, label: "Scoring context intelligence" },
	{ progress: 25, label: "Reading uploaded files" },
	{ progress: 40, label: "Searching industry landscape" },
	{ progress: 60, label: "Reviewing competitors" },
	{ progress: 80, label: "Finding market gaps, signal patterns, assumptions, and content angles" },
	{ progress: 100, label: "Research brief ready" },
];

const fallbackWorkerUrl = "http://127.0.0.1:8787/research";
let db: DatabaseSync | null = null;

function openResearchDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS research_jobs (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'queued',
			progress INTEGER NOT NULL DEFAULT 10,
			stage TEXT NOT NULL DEFAULT 'Scoring context intelligence',
			profile_snapshot TEXT NOT NULL DEFAULT '{}',
			payload TEXT,
			brief TEXT,
			method TEXT NOT NULL DEFAULT '',
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			completed_at TEXT
		);

		CREATE INDEX IF NOT EXISTS research_jobs_created_at_idx
			ON research_jobs (created_at DESC);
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

function jobFromRow(row: ResearchJobRow): ResearchJob {
	return {
		id: row.id,
		title: row.title,
		status: row.status,
		progress: Number(row.progress) || 0,
		stage: row.stage,
		profile_snapshot: sanitizeBusinessProfile(parseJson<Partial<BusinessProfile>>(row.profile_snapshot, demoProfile)),
		payload: parseJson<ResearchPayload | null>(row.payload, null),
		brief: parseJson<ResearchBrief | null>(row.brief, null),
		method: row.method || "",
		error: row.error || "",
		created_at: row.created_at,
		updated_at: row.updated_at,
		completed_at: row.completed_at,
	};
}

function ensureJob(row: unknown): ResearchJob | null {
	return row ? jobFromRow(row as ResearchJobRow) : null;
}

function firstWords(value: string, maxWords: number): string {
	const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function mergePoints(items: Array<string | undefined | null>, fallback: string[] = [], limit = 6): string[] {
	const seen = new Set<string>();
	const output: string[] = [];

	for (const item of [...items, ...fallback]) {
		const clean = String(item || "").trim();
		if (!clean || seen.has(clean.toLowerCase())) continue;
		seen.add(clean.toLowerCase());
		output.push(clean);
		if (output.length >= limit) break;
	}

	return output;
}

function prefixedPoints(prefix: string, value: string): string[] {
	return textToPoints(value).map((item) => `${prefix}: ${item}`);
}

function safeUrlFromLine(line: string): string {
	const raw = line.trim();
	if (!/^https?:\/\//i.test(raw)) return "";

	try {
		const url = new URL(raw);
		const blockedHosts = ["localhost", "127.0.0.1", "0.0.0.0", "::1"];
		if (blockedHosts.includes(url.hostname.toLowerCase())) return "";
		return url.toString();
	} catch {
		return "";
	}
}

function competitorNameFromLine(line: string, index: number): string {
	const raw = line.trim();
	const url = safeUrlFromLine(raw);
	if (!url) return raw || `Competitor ${index + 1}`;

	try {
		const parsed = new URL(url);
		return parsed.hostname.replace(/^www\./i, "");
	} catch {
		return raw || `Competitor ${index + 1}`;
	}
}

function parseCompetitors(value: string): ResearchCompetitor[] {
	return textToPoints(value)
		.slice(0, 12)
		.map((line, index) => {
			const url = safeUrlFromLine(line);
			const name = competitorNameFromLine(line, index);
			const snippet = url
				? "URL supplied for worker-powered review. Local fallback keeps this as source evidence without fetching it."
				: line;

			return {
				name,
				url,
				source: line,
				snippet,
			};
		});
}

function competitorBenchmark(competitor: ResearchCompetitor): Record<string, string> {
	const snippet = competitor.snippet.toLowerCase();

	return {
		offer_clarity:
			snippet.includes("service") || snippet.includes("solution") || snippet.includes("specialist")
				? "Visible"
				: "Needs review",
		trust_signals:
			snippet.includes("review") || snippet.includes("testimonial") || snippet.includes("certified")
				? "Visible"
				: "Weak/unknown",
		cta_strength:
			snippet.includes("book") || snippet.includes("contact") || snippet.includes("consult")
				? "Visible"
				: "Weak/unknown",
		proof_visibility:
			snippet.includes("case") || snippet.includes("result") || snippet.includes("portfolio")
				? "Visible"
				: "Weak/unknown",
		positioning_gap: "Review live page for proof depth, CTA clarity, comparison ease, and objection handling.",
	};
}

function competitorStrengths(competitor: ResearchCompetitor, profile: BusinessProfile): string {
	const snippet = competitor.snippet.toLowerCase();

	if (snippet.includes("case") || snippet.includes("result")) {
		return "Uses proof-oriented language and likely gives buyers evidence to trust the offer.";
	}

	if (snippet.includes("seo") || snippet.includes("marketing")) {
		return "Positions around discoverability and acquisition, which can be compelling for growth-minded buyers.";
	}

	return `Competes for attention in ${profile.industry || "the selected industry"} and may already own category language buyers recognize.`;
}

function competitorGaps(competitor: ResearchCompetitor): string {
	const snippet = competitor.snippet.toLowerCase();

	if (!snippet || snippet.includes("worker-powered review")) {
		return "No live page text was read locally, so this competitor needs a worker-powered review before launch.";
	}

	if (!snippet.includes("process") && !snippet.includes("how it works")) {
		return "May not explain the process clearly enough for cautious buyers comparing risk and effort.";
	}

	return "Likely leaves room to make the buyer journey more specific, transparent, and connected to operational outcomes.";
}

export function getResearchWorkerUrl(): string {
	return getServerEnv("BDLP_RESEARCH_WORKER_URL", fallbackWorkerUrl);
}

export function isResearchWorkerConfigured(): boolean {
	return Boolean(getResearchWorkerUrl());
}

export function generateResearchQueries(profile: BusinessProfile): string[] {
	const industry = profile.industry || "business";
	const region = profile.target_region || "target region";
	const offer = profile.offer_summary || profile.market_position || "offer";
	const segments = textToPoints(profile.target_segments).slice(0, 4);
	const territories = textToPoints(profile.lead_search_territories).slice(0, 4);
	const triggers = textToPoints(profile.buying_triggers).slice(0, 4);
	const signals = textToPoints(profile.lead_signal_taxonomy).slice(0, 4);
	const questions = textToPoints(profile.research_questions).slice(0, 4);
	const seedQueries = [
		`${industry} customer expectations ${region}`,
		`${industry} competitors ${region}`,
		`${industry} market gaps ${region}`,
		`${industry} UX patterns website conversion trust signals`,
		`${offer} buyer pain points objections`,
		`${industry} ideal customer profile decision maker`,
		`${industry} buying committee ${region}`,
		`${industry} proof case studies reviews`,
	];

	const dynamicQueries = [
		...segments.flatMap((segment) => [
			`${segment} opportunities ${region}`,
			`${segment} directories ${territories[0] || region}`,
		]),
		...territories.map((territory) => `${industry} ${territory} public directory competitors`),
		...triggers.map((trigger) => `${industry} ${trigger} market trigger`),
		...signals.map((signal) => `${industry} ${signal} audience intent signals`),
		...questions,
	];

	return mergePoints([...seedQueries, ...dynamicQueries], [], 24);
}

export function buildResearchPayload(job: ResearchJob): ResearchPayload {
	const profile = job.profile_snapshot;
	const quality = contextQualityReport(profile);
	const hash = createHash("sha256").update(JSON.stringify(profile)).digest("hex");

	return {
		job_id: job.id,
		profile,
		context_quality: quality,
		context_version: {
			label: profile.context_version_label || "Unlabeled context",
			hash,
		},
		lead_criteria: {
			segments: textToPoints(profile.target_segments),
			territories: textToPoints(profile.lead_search_territories),
			channels: textToPoints(profile.lead_source_channels),
			taxonomy: textToPoints(profile.lead_signal_taxonomy),
			triggers: textToPoints(profile.buying_triggers),
			qualification_rules: textToPoints(profile.qualification_rules),
			disqualification_rules: textToPoints(profile.disqualification_rules),
		},
		files: getMediaAssetsByIds(profile.research_attachment_ids).map((asset) => ({
			id: asset.id,
			name: asset.original_name || asset.filename,
			url: asset.url,
			text: mediaAssetTextExcerpt(asset, 4000),
			note: "File metadata and best-effort text excerpt were imported from Business Context attachments.",
		})),
		competitors: parseCompetitors(profile.known_competitors),
		search_queries: generateResearchQueries(profile),
		created_at: job.created_at,
	};
}

async function maybeCallResearchWorker(payload: ResearchPayload): Promise<ResearchBrief | null> {
	const workerUrl = getResearchWorkerUrl();
	if (!workerUrl) return null;

	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 8000);

	try {
		const response = await fetch(workerUrl, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
			},
			body: JSON.stringify(payload),
			signal: controller.signal,
		});

		if (!response.ok) return null;

		const body = (await response.json()) as JsonRecord;
		const brief = body.brief && typeof body.brief === "object" ? body.brief : body;
		if (!brief || typeof brief !== "object" || !("sections" in brief)) return null;

		return brief as ResearchBrief;
	} catch {
		return null;
	} finally {
		clearTimeout(timeout);
	}
}

export function generateLocalResearchBrief(payload: ResearchPayload, workerAttempted: boolean): ResearchBrief {
	const profile = payload.profile;
	const business = profile.business_name || "the business";
	const industry = profile.industry || "the selected industry";
	const region = profile.target_region || "the target region";
	const quality = payload.context_quality;
	const version = payload.context_version;
	const segments = payload.lead_criteria.segments;
	const territories = payload.lead_criteria.territories;
	const channels = payload.lead_criteria.channels;
	const taxonomy = payload.lead_criteria.taxonomy;
	const triggers = payload.lead_criteria.triggers;
	const approvals = payload.lead_criteria.qualification_rules;
	const rejections = payload.lead_criteria.disqualification_rules;
	const proof = textToPoints(profile.proof_assets);
	const caseStudies = textToPoints(profile.case_studies);
	const objections = textToPoints(profile.common_objections);
	const questions = textToPoints(profile.research_questions);
	const assumptions = textToPoints(profile.context_assumptions);
	const citations: ResearchCitation[] = [];
	const competitors = payload.competitors.map((competitor) => {
		const enriched = {
			...competitor,
			strengths: competitorStrengths(competitor, profile),
			gaps: competitorGaps(competitor),
			evidence: competitor.snippet || competitor.source,
			benchmark: competitorBenchmark(competitor),
		};

		if (enriched.url) {
			citations.push({
				label: enriched.name,
				url: enriched.url,
				type: "Competitor page",
			});
		}

		return enriched;
	});
	const competitorRows =
		competitors.length > 0
			? competitors
			: [
					{
						name: "Direct local competitors",
						url: "",
						source: "Inferred from industry and region inputs.",
						snippet: "Named competitors were not supplied.",
						strengths: "Likely compete through proximity, reviews, relationships, and visible trust signals.",
						gaps: "Specific competitor URLs were not supplied, so the next research pass should collect named examples and screenshots.",
						evidence: "Inferred from industry and region inputs.",
						benchmark: {
							offer_clarity: "Unknown",
							trust_signals: "Unknown",
							cta_strength: "Unknown",
							proof_visibility: "Unknown",
							positioning_gap: "Needs named competitor review.",
						},
					},
				];
	const fileNotes = payload.files.map((file) => ({
		title: file.name,
		body: file.text ? firstWords(file.text, 46) : file.note || "File stored, but no text could be extracted locally.",
	}));

	for (const file of payload.files) {
		if (!file.url) continue;
		citations.push({
			label: file.name,
			url: file.url,
			type: "Uploaded file",
		});
	}

	return {
		generated_at: nowIso(),
		method: workerAttempted
			? "Local fallback synthesis after the research worker was unavailable."
			: "Local fallback synthesis. Start tools/research-worker/server.js for live search, Kimi, Ollama, or another worker.",
		business,
		industry,
		region,
		sections: {
			"industry-summary": {
				title: "Industry Summary",
				items: [
					`${business} operates in ${industry}, focused on ${region}. Buyers in this space usually compare providers through trust, proof, speed of response, clarity of offer, and perceived risk.`,
					`The offer should be framed around practical outcomes: ${firstWords(profile.offer_summary, 44) || "the outcome described in Business Context"}.`,
					"The UX direction should prioritize evidence, plain-language value, low-friction contact paths, and messaging that respects the buyer risk behind the decision.",
				],
			},
			"context-quality": {
				title: "Context Quality Score",
				items: mergePoints(
					[
						`Context quality: ${quality.score}% - ${quality.level}.`,
						`Context version: ${version.label} (${version.hash.slice(0, 10)}).`,
						...quality.strengths,
						...quality.gaps.map((gap) => `Improve next: ${gap}`),
					],
					["Do not start high-volume scraping until the ICP, proof, market signals, and ignore rules are strong enough to filter noisy findings."],
					10,
				),
			},
			"market-position": {
				title: "Market Position And Differentiation",
				items: mergePoints(
					[
						profile.market_position ? `Position: ${profile.market_position}` : "",
						profile.positioning_canvas ? `Positioning canvas: ${profile.positioning_canvas}` : "",
						profile.differentiation ? `Differentiation: ${profile.differentiation}` : "",
						profile.brand_voice ? `Voice: ${profile.brand_voice}` : "",
					],
					[
						"Clarify the specific market role before content generation: who this is best for, what it replaces, and why it is lower risk than the obvious alternatives.",
						"Use proof assets and process clarity to avoid sounding like a generic provider in the category.",
					],
					6,
				),
			},
			"ideal-client-profile": {
				title: "Ideal Client Profile",
				items: mergePoints(textToPoints(profile.ideal_customer_profile), [
					"The scraper should prefer sources with visible evidence of need, fit, activity, and relevant decision context.",
				], 8),
			},
			"icp-anti-icp-matrix": {
				title: "ICP / Anti-ICP Matrix",
				items: mergePoints(
					[
						...prefixedPoints("Best fit", profile.best_fit_customers),
						...prefixedPoints("Acceptable fit", profile.acceptable_fit_customers),
						...prefixedPoints("Bad fit", profile.bad_fit_customers),
						...prefixedPoints("Must-have signal", profile.must_have_signals),
						...prefixedPoints("Nice-to-have signal", profile.nice_to_have_signals),
						...prefixedPoints("Needs review", profile.needs_review_signals),
					],
					[
						"Use this matrix as the first filter before scoring individual findings.",
						"Bad-fit criteria should be strong enough to prevent wasted research and content capacity.",
					],
					16,
				),
			},
			"buying-committee": {
				title: "Buying Committee Map",
				items: mergePoints(textToPoints(profile.buying_committee), [
					"Content should speak to the economic buyer while reducing friction for operational influencers and skeptical reviewers.",
					"The scraper should capture visible clues about who owns budget, operations, or decision influence.",
				], 10),
			},
			"pains-triggers": {
				title: "Customer Pains And Buying Triggers",
				items: mergePoints(triggers, [
					"Pain: buyers struggle to tell strong providers from generic providers when pages use the same promises and vague proof.",
					"Pain: decision-makers fear wasting budget, time, reputation, or operational capacity on a solution that does not produce visible change.",
					"Trigger: a competitor is becoming more visible, winning reviews, or presenting a clearer buying path.",
					"Trigger: the current content system creates weak-fit enquiries, poor follow-up consistency, or a gap between interest and booked consultations.",
				], 8),
			},
			"competitor-analysis": {
				title: "Competitor Benchmark Matrix",
				competitors: competitorRows,
			},
			"market-gaps": {
				title: "Market Gaps",
				items: [
					"Many competitors explain services before they prove fit. This creates room for a research-backed homepage path that starts with buyer context, qualification, and proof.",
					"There is an opportunity to make comparison easier with visible outcomes, process clarity, FAQs, and objection-handling sections.",
					"Competitors often underuse operational details such as response workflow, onboarding expectations, timelines, and handoff quality.",
				],
			},
			"ux-expectations": {
				title: "UX Expectations For This Industry",
				items: [
					"Fast mobile scanning: headline, proof, offer fit, and contact path need to be understandable within the first viewport.",
					"Trust architecture: testimonials, case evidence, team credibility, process steps, and clear next actions should support each other.",
					"Low-friction conversion: forms should ask only for decision-useful information and set expectations for what happens next.",
					"Content hierarchy: pages should move from pain and context, to proof, to process, to offer, to next step.",
				],
			},
			"scraper-search-plan": {
				title: "Business Info Scraper Search Plan",
				items: mergePoints(
					[
						...(segments.length ? segments : [industry]).map((segment) => {
							const territory = territories[0] || region;
							return `Search for ${segment} in ${territory} and capture source evidence, website quality, contact path, and visible fit.`;
						}),
						...channels.map((channel) => `Use source channel: ${channel}.`),
					],
					[
						"Prioritize sources with active websites, visible contact paths, recent proof, and a clear reason to care about the offer.",
						"Capture the exact observation that makes each finding worth reviewing so personas and content prompts can reuse it.",
						"Do not collect names only. Each finding needs source, fit reason, visible trigger, and next research question.",
					],
					10,
				),
			},
			"market-signal-taxonomy": {
				title: "Market Signal Taxonomy",
				items: mergePoints(taxonomy, [
					"Each scraped source should be tagged with at least one fit, pain, intent, trust, or urgency signal where evidence exists.",
					"Signal tags should come from public evidence, not guesswork. If the evidence is weak, mark the finding for review.",
				], 10),
			},
			"priority-scorecard": {
				title: "Research Priority Scorecard",
				items: mergePoints(
					[
						...approvals.map((rule) => `Prioritize/check: ${rule}`),
						...rejections.map((rule) => `Ignore/filter: ${rule}`),
						...proof.map((asset) => `Proof to look for or reference: ${asset}`),
					],
					[
						"Score higher when fit, need, source evidence, decision-maker clarity, and contact quality are all visible.",
						"Hold for review when the company looks promising but the buyer, territory, or service fit is unclear.",
						"Ignore early when the source lacks fit, activity, contactability, or a plausible reason to need the offer.",
					],
					12,
				),
			},
			"proof-and-objection-bank": {
				title: "Proof And Objection Bank",
				items: mergePoints(
					[
						...proof.map((item) => `Proof asset: ${item}`),
						...caseStudies.map((item) => `Case example: ${item}`),
						...objections.map((item) => `Objection to answer: ${item}`),
					],
					[
						"Content should use proof that matches the market signal and persona, not a generic credibility claim.",
						"Objections should be answered before asking for a call when the evidence suggests high skepticism or high operational risk.",
					],
					14,
				),
			},
			"messaging-angles": {
				title: "Messaging Angles",
				items: [
					"Open with the specific business problem the buyer already feels, then connect the offer to a controlled path forward.",
					"Use comparison language carefully: show what makes the approach more practical without attacking competitors.",
					"Make the first post or newsletter useful by referencing a visible gap, a possible improvement, or a trust signal the audience already cares about.",
					"Keep the tone consultative and evidence-led. The goal is to earn a conversation, not force a pitch.",
				],
			},
			"risks-assumptions": {
				title: "Research Confidence, Assumptions, And Gaps",
				items: mergePoints(
					[
						...assumptions.map((item) => `Known assumption: ${item}`),
						...questions.map((item) => `Research question: ${item}`),
					],
					[
						"Confirmed facts come from the saved Business Context, uploaded text-like files, and supplied public competitor URLs.",
						"Inferences should be validated with live search, current competitor screenshots, and real campaign outcomes before scaling scraping.",
						"This local pass can preserve provided competitor URLs, but PDF/DOCX extraction and live search should be handled by the external worker.",
						"Competitor conclusions should be refreshed with current search results before a real campaign launch.",
						"ICP and priority rules should be tested against actual content and campaign outcomes once the dashboard begins storing records.",
					],
					14,
				),
			},
			"citations-sources": {
				title: "Citations And Sources",
				citations,
				queries: payload.search_queries,
				files: fileNotes,
			},
		},
	};
}

export function createResearchJob(overrides: Partial<BusinessProfile> = {}): ResearchJob {
	const currentProfile = getBusinessProfile();
	const profile = sanitizeBusinessProfile({
		...currentProfile,
		...overrides,
		research_attachment_ids: overrides.research_attachment_ids ?? currentProfile.research_attachment_ids,
	});
	const id = randomUUID();
	const title = `${profile.business_name || "Business"} research - ${new Date().toLocaleString("en-ZA", {
		dateStyle: "medium",
		timeStyle: "short",
	})}`;
	const database = openResearchDb();

	database.prepare(`
		INSERT INTO research_jobs (
			id,
			title,
			status,
			progress,
			stage,
			profile_snapshot,
			created_at,
			updated_at
		)
		VALUES (?, ?, 'queued', 10, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(id, title, researchStages[0].label, JSON.stringify(profile));

	const job = getResearchJob(id);
	if (!job) throw new Error("Research job was not created.");
	return job;
}

export function getResearchJob(id: string): ResearchJob | null {
	const row = openResearchDb().prepare("SELECT * FROM research_jobs WHERE id = ?").get(id);
	return ensureJob(row);
}

export function getLatestResearchJob(): ResearchJob | null {
	const row = openResearchDb()
		.prepare("SELECT * FROM research_jobs ORDER BY datetime(created_at) DESC, rowid DESC LIMIT 1")
		.get();
	return ensureJob(row);
}

function updateResearchJob(
	id: string,
	values: Partial<Pick<ResearchJob, "status" | "progress" | "stage" | "payload" | "brief" | "method" | "error" | "completed_at">>,
): ResearchJob {
	const current = getResearchJob(id);
	if (!current) throw new Error("Research job not found.");

	const next = {
		status: values.status ?? current.status,
		progress: values.progress ?? current.progress,
		stage: values.stage ?? current.stage,
		payload: values.payload === undefined ? current.payload : values.payload,
		brief: values.brief === undefined ? current.brief : values.brief,
		method: values.method ?? current.method,
		error: values.error ?? current.error,
		completed_at: values.completed_at === undefined ? current.completed_at : values.completed_at,
	};

	openResearchDb().prepare(`
		UPDATE research_jobs
		SET
			status = ?,
			progress = ?,
			stage = ?,
			payload = ?,
			brief = ?,
			method = ?,
			error = ?,
			completed_at = ?,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?
	`).run(
		next.status,
		next.progress,
		next.stage,
		next.payload ? JSON.stringify(next.payload) : null,
		next.brief ? JSON.stringify(next.brief) : null,
		next.method,
		next.error,
		next.completed_at,
		id,
	);

	const updated = getResearchJob(id);
	if (!updated) throw new Error("Research job not found after update.");
	return updated;
}

export async function runResearchJob(id: string): Promise<ResearchJob> {
	let job = updateResearchJob(id, {
		status: "running",
		progress: 10,
		stage: researchStages[0].label,
		error: "",
	});

	for (const stage of researchStages.slice(1, 5)) {
		job = updateResearchJob(id, {
			status: "running",
			progress: stage.progress,
			stage: stage.label,
		});
	}

	const payload = buildResearchPayload(job);
	job = updateResearchJob(id, {
		status: "running",
		progress: 80,
		stage: researchStages[4].label,
		payload,
	});

	const workerBrief = await maybeCallResearchWorker(payload);
	const brief = workerBrief
		? {
				...workerBrief,
				method: workerBrief.method || "External research worker.",
			}
		: generateLocalResearchBrief(payload, true);
	const method = brief.method;

	return updateResearchJob(id, {
		status: "complete",
		progress: 100,
		stage: researchStages[5].label,
		payload,
		brief,
		method,
		completed_at: nowIso(),
	});
}
