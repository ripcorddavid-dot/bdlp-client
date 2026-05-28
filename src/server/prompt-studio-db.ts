import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";

export type PromptOverrideMode = "append" | "replace";

export type PromptOverride = {
	prompt_id: string;
	mode: PromptOverrideMode;
	enabled: boolean;
	override_text: string;
	created_at: string;
	updated_at: string;
};

export type PromptVersion = PromptOverride & {
	id: string;
	version_number: number;
	note: string;
};

export type PromptTestScore = {
	brand_voice: number;
	usefulness: number;
	source_grounding: number;
	cta_clarity: number;
	ai_filler_risk: number;
	overall: number;
	notes: string[];
};

export type PromptTestResult = {
	prompt_id: string;
	sample_channel: string;
	base_prompt: string;
	effective_prompt: string;
	diff_summary: string[];
	preview_output: string;
	score: PromptTestScore;
};

export type PromptAuditRecord = {
	id: string;
	prompt_id: string;
	prompt_version_id: string;
	job_id: string;
	item_id: string;
	channel: string;
	title: string;
	model: string;
	prompt_hash: string;
	output_score: number;
	notes: string;
	created_at: string;
};

export type PromptDefinition = {
	id: string;
	label: string;
	area: "Live AI" | "Local Generator" | "Image Agent";
	description: string;
	status: "live" | "local" | "scaffold";
	source_file: string;
	variables: string[];
};

export type PromptStudioEntry = PromptDefinition & {
	override: PromptOverride | null;
};

const promptDefinitions: PromptDefinition[] = [
	{
		id: "kimi.system",
		label: "Kimi System Message",
		area: "Live AI",
		description: "The system message sent with every Kimi chat completion call.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["model", "base_url"],
	},
	{
		id: "kimi.calendar_batch",
		label: "Post Content Batch Generator",
		area: "Live AI",
		description: "Generates blog, newsletter, LinkedIn, X, and Threads text drafts from business context, personas, research, news, and schedule settings.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["workspace context", "campaign", "persona", "channels", "schedule", "fresh news", "generation notes"],
	},
	{
		id: "kimi.campaign_brief",
		label: "Campaign Brief Prompt",
		area: "Live AI",
		description: "Creates a strategic campaign brief from the current workspace context.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["workspace context", "campaign", "persona", "generation notes"],
	},
	{
		id: "kimi.newsletter_improvement",
		label: "Newsletter Improvement Prompt",
		area: "Live AI",
		description: "Reviews a selected newsletter draft and returns a practical improvement memo.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["workspace context", "selected newsletter", "campaign", "generation notes"],
	},
	{
		id: "kimi.persona_refinement",
		label: "Persona Refinement Prompt",
		area: "Live AI",
		description: "Recommends persona improvements and content implications.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["workspace context", "persona", "generation notes"],
	},
	{
		id: "kimi.research_summary",
		label: "Research Summary Prompt",
		area: "Live AI",
		description: "Summarizes the latest research brief into market signals, risks, and next actions.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["workspace context", "campaign", "generation notes"],
	},
	{
		id: "kimi.chat",
		label: "AI Writer Chat Prompt",
		area: "Live AI",
		description: "Answers operator questions inside the AI Writer using workspace context and recent chat history.",
		status: "live",
		source_file: "src/server/kimi-db.ts",
		variables: ["workspace context", "chat history", "user message"],
	},
	{
		id: "campaign_builder.local",
		label: "Campaign Builder Local Rules",
		area: "Local Generator",
		description: "Deterministic content package rules for blog, newsletter, social posts, CTA, and source references.",
		status: "local",
		source_file: "src/server/campaign-builder.ts",
		variables: ["goal", "offer", "persona", "topic", "channels", "CTA", "date range"],
	},
	{
		id: "funnel_builder.local",
		label: "Lead Funnel Builder Local Rules",
		area: "Local Generator",
		description: "Deterministic funnel copy rules for landing page idea, lead magnet, welcome email, follow-up email, blog, and social promo posts.",
		status: "local",
		source_file: "src/server/funnel-builder.ts",
		variables: ["lead magnet", "audience", "CTA", "offer", "date range"],
	},
	{
		id: "repurposing.local",
		label: "Repurposing Engine Local Rules",
		area: "Local Generator",
		description: "Deterministic rules for turning one blog/news item into newsletters, social angles, image prompts, and website FAQ snippets.",
		status: "local",
		source_file: "src/server/repurposing-engine.ts",
		variables: ["source item", "source references", "CTA", "schedule"],
	},
	{
		id: "marketing_image.prompt_agent",
		label: "Image Prompt Agent",
		area: "Image Agent",
		description: "Builds GPT Image-ready prompts from approved text content, business profile, website context, research, personas, and source references.",
		status: "scaffold",
		source_file: "src/server/marketing-image-agents.ts",
		variables: ["content item", "brand", "persona", "website context", "research", "source references"],
	},
	{
		id: "marketing_image.editing_agent",
		label: "Image Editing Agent",
		area: "Image Agent",
		description: "Plans brand-fit cleanup, no-text cleanup, AI artifact repair, platform crop, and review checks after image generation.",
		status: "scaffold",
		source_file: "src/server/marketing-image-agents.ts",
		variables: ["generated image", "brand palette", "platform size", "quality checks"],
	},
];

let db: DatabaseSync | null = null;

function openPromptStudioDb(): DatabaseSync {
	if (db) return db;
	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
	db = new DatabaseSync(dbPath);
	db.exec(`
		CREATE TABLE IF NOT EXISTS ai_prompt_overrides (
			prompt_id TEXT PRIMARY KEY,
			mode TEXT NOT NULL DEFAULT 'append',
			enabled INTEGER NOT NULL DEFAULT 1,
			override_text TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE TABLE IF NOT EXISTS ai_prompt_versions (
			id TEXT PRIMARY KEY,
			prompt_id TEXT NOT NULL DEFAULT '',
			version_number INTEGER NOT NULL DEFAULT 1,
			mode TEXT NOT NULL DEFAULT 'append',
			enabled INTEGER NOT NULL DEFAULT 1,
			override_text TEXT NOT NULL DEFAULT '',
			note TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS ai_prompt_versions_prompt_idx
			ON ai_prompt_versions (prompt_id, version_number DESC);

		CREATE TABLE IF NOT EXISTS ai_prompt_audit_events (
			id TEXT PRIMARY KEY,
			prompt_id TEXT NOT NULL DEFAULT '',
			prompt_version_id TEXT NOT NULL DEFAULT '',
			job_id TEXT NOT NULL DEFAULT '',
			item_id TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT '',
			title TEXT NOT NULL DEFAULT '',
			model TEXT NOT NULL DEFAULT '',
			prompt_hash TEXT NOT NULL DEFAULT '',
			output_score INTEGER NOT NULL DEFAULT 0,
			notes TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS ai_prompt_audit_created_idx
			ON ai_prompt_audit_events (created_at DESC);
	`);
	return db;
}

function normalizeMode(value: unknown): PromptOverrideMode {
	return String(value || "").toLowerCase() === "replace" ? "replace" : "append";
}

function overrideFromRow(row: Record<string, unknown> | undefined): PromptOverride | null {
	if (!row) return null;
	return {
		prompt_id: String(row.prompt_id || ""),
		mode: normalizeMode(row.mode),
		enabled: Number(row.enabled) !== 0,
		override_text: String(row.override_text || ""),
		created_at: String(row.created_at || ""),
		updated_at: String(row.updated_at || ""),
	};
}

function versionFromRow(row: Record<string, unknown> | undefined): PromptVersion | null {
	if (!row) return null;
	return {
		id: String(row.id || ""),
		prompt_id: String(row.prompt_id || ""),
		version_number: Number(row.version_number) || 1,
		mode: normalizeMode(row.mode),
		enabled: Number(row.enabled) !== 0,
		override_text: String(row.override_text || ""),
		note: String(row.note || ""),
		created_at: String(row.created_at || ""),
		updated_at: String(row.updated_at || ""),
	};
}

function auditFromRow(row: Record<string, unknown> | undefined): PromptAuditRecord | null {
	if (!row) return null;
	return {
		id: String(row.id || ""),
		prompt_id: String(row.prompt_id || ""),
		prompt_version_id: String(row.prompt_version_id || ""),
		job_id: String(row.job_id || ""),
		item_id: String(row.item_id || ""),
		channel: String(row.channel || ""),
		title: String(row.title || ""),
		model: String(row.model || ""),
		prompt_hash: String(row.prompt_hash || ""),
		output_score: Number(row.output_score) || 0,
		notes: String(row.notes || ""),
		created_at: String(row.created_at || ""),
	};
}

export function getPromptDefinitions(): PromptDefinition[] {
	return promptDefinitions.map((definition) => ({ ...definition, variables: [...definition.variables] }));
}

export function getPromptOverride(promptId: string): PromptOverride | null {
	const row = openPromptStudioDb()
		.prepare("SELECT * FROM ai_prompt_overrides WHERE prompt_id = ?")
		.get(promptId) as Record<string, unknown> | undefined;
	return overrideFromRow(row);
}

export function getPromptStudioEntries(): PromptStudioEntry[] {
	return getPromptDefinitions().map((definition) => ({
		...definition,
		override: getPromptOverride(definition.id),
	}));
}

export function getPromptVersions(promptId: string, limit = 20): PromptVersion[] {
	const rows = openPromptStudioDb()
		.prepare("SELECT * FROM ai_prompt_versions WHERE prompt_id = ? ORDER BY version_number DESC LIMIT ?")
		.all(String(promptId || "").trim(), Math.max(1, Math.min(100, limit))) as Array<Record<string, unknown>>;
	return rows.map(versionFromRow).filter(Boolean) as PromptVersion[];
}

export function getLatestPromptVersion(promptId: string): PromptVersion | null {
	const row = openPromptStudioDb()
		.prepare("SELECT * FROM ai_prompt_versions WHERE prompt_id = ? ORDER BY version_number DESC LIMIT 1")
		.get(String(promptId || "").trim()) as Record<string, unknown> | undefined;
	return versionFromRow(row);
}

function nextVersionNumber(promptId: string): number {
	const row = openPromptStudioDb()
		.prepare("SELECT MAX(version_number) AS max_version FROM ai_prompt_versions WHERE prompt_id = ?")
		.get(promptId) as { max_version?: number } | undefined;
	return (Number(row?.max_version) || 0) + 1;
}

export function savePromptOverride(input: {
	prompt_id: unknown;
	mode?: unknown;
	enabled?: unknown;
	override_text?: unknown;
	note?: unknown;
}): PromptOverride {
	const promptId = String(input.prompt_id || "").trim();
	if (!promptDefinitions.some((definition) => definition.id === promptId)) {
		throw new Error("Unknown prompt id.");
	}
	const mode = normalizeMode(input.mode);
	const enabled = /^(1|true|yes|on)$/i.test(String(input.enabled ?? "true"));
	const overrideText = String(input.override_text || "").slice(0, 120000);
	const note = String(input.note || "").trim().slice(0, 1000);
	const versionId = randomUUID();
	const versionNumber = nextVersionNumber(promptId);
	openPromptStudioDb().prepare(`
		INSERT INTO ai_prompt_versions (
			id, prompt_id, version_number, mode, enabled, override_text, note, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(versionId, promptId, versionNumber, mode, enabled ? 1 : 0, overrideText, note);

	openPromptStudioDb().prepare(`
		INSERT INTO ai_prompt_overrides (prompt_id, mode, enabled, override_text, created_at, updated_at)
		VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(prompt_id) DO UPDATE SET
			mode = excluded.mode,
			enabled = excluded.enabled,
			override_text = excluded.override_text,
			updated_at = CURRENT_TIMESTAMP
	`).run(promptId, mode, enabled ? 1 : 0, overrideText);

	const saved = getPromptOverride(promptId);
	if (!saved) throw new Error("Prompt override could not be saved.");
	return saved;
}

export function restorePromptVersion(versionId: unknown): PromptOverride {
	const cleanId = String(versionId || "").trim();
	const version = versionFromRow(openPromptStudioDb()
		.prepare("SELECT * FROM ai_prompt_versions WHERE id = ?")
		.get(cleanId) as Record<string, unknown> | undefined);
	if (!version) throw new Error("Prompt version not found.");
	return savePromptOverride({
		prompt_id: version.prompt_id,
		mode: version.mode,
		enabled: version.enabled,
		override_text: version.override_text,
		note: `Restored from version ${version.version_number}.`,
	});
}

export function resetPromptOverride(promptId: unknown): void {
	const id = String(promptId || "").trim();
	openPromptStudioDb().prepare("DELETE FROM ai_prompt_overrides WHERE prompt_id = ?").run(id);
}

export function applyPromptOverride(promptId: string, basePrompt: string): string {
	const override = getPromptOverride(promptId);
	if (!override?.enabled || !override.override_text.trim()) return basePrompt;
	if (override.mode === "replace") return override.override_text.trim();
	return [
		basePrompt,
		"",
		"OPERATOR PROMPT OVERRIDE:",
		override.override_text.trim(),
	].join("\n");
}

function clampScore(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

function fillerRisk(text: string): number {
	const filler = [
		"elevate",
		"leverage",
		"seamless",
		"game changer",
		"unlock",
		"transform",
		"in today's world",
		"cultivate",
	];
	const lower = text.toLowerCase();
	return clampScore(100 - filler.reduce((score, phrase) => score + (lower.includes(phrase) ? 14 : 0), 0));
}

export function scorePromptOutput(output: string): PromptTestScore {
	const text = String(output || "");
	const lower = text.toLowerCase();
	const hasCta = /\b(book|reply|review|download|schedule|start|ask|contact|send|open|approve|check)\b/i.test(text);
	const hasSource = /\b(source|according|research|website|brief|context|http|www\.)\b/i.test(text);
	const usefulSignals = (text.match(/\b(check|step|because|risk|proof|example|decision|buyer|workflow|next)\b/gi) || []).length;
	const brandSignals = (text.match(/\b(clear|practical|proof|specific|useful|buyer|workflow|context)\b/gi) || []).length;
	const notes: string[] = [];
	if (!hasCta) notes.push("CTA could be clearer.");
	if (!hasSource) notes.push("Source grounding is light.");
	if (lower.includes("elevate") || lower.includes("unlock")) notes.push("AI-sounding filler detected.");
	if (text.length < 120) notes.push("Preview is short; test with a fuller sample before production.");
	const scores = {
		brand_voice: clampScore(60 + brandSignals * 6),
		usefulness: clampScore(55 + usefulSignals * 5),
		source_grounding: hasSource ? 82 : 45,
		cta_clarity: hasCta ? 84 : 48,
		ai_filler_risk: fillerRisk(text),
	};
	const overall = clampScore((scores.brand_voice + scores.usefulness + scores.source_grounding + scores.cta_clarity + scores.ai_filler_risk) / 5);
	return { ...scores, overall, notes: notes.length ? notes : ["Preview looks usable for a sandbox pass."] };
}

function sampleOutput(promptId: string, channel: string, prompt: string): string {
	const target = String(channel || "linkedin").toLowerCase();
	const theme = prompt.match(/Campaign theme: ([^\n]+)/i)?.[1] || "a useful marketing automation idea";
	if (target === "blog") {
		return `<article><h1>${theme}: what to check before publishing</h1><p>A useful blog should open with the buyer problem, connect it to saved context, and show what proof should be checked before approval.</p><h2>Why this matters</h2><p>The practical risk is publishing confident copy without source grounding. The safer move is to turn the prompt into a clear proof checklist.</p><h2>Next step</h2><p>Review the source references, then approve only the claims the business can stand behind.</p><section><h2>Sources</h2><p>Source: Business Context and saved research brief.</p></section></article>`;
	}
	if (target === "newsletter") {
		return `<section><h1>${theme}</h1><p>Here is the useful version: one idea, one proof point, one practical next action.</p><p>Check the saved source context before sending, then ask the reader to reply with the workflow they want reviewed.</p><p>CTA: reply with the process that still feels too manual.</p><p>Source: Business Context and research summary.</p></section>`;
	}
	if (target === "x") {
		return `${theme}: good automation copy starts with the buyer's real friction, not a louder CTA. Check the proof, cut the filler, then ask for one small next step. Source: saved context.`;
	}
	if (target === "threads") {
		return `1/ ${theme}\n\n2/ The useful test is simple: does this help the buyer make one decision faster?\n\n3/ If not, the prompt needs more context, proof, and a clearer CTA.\n\n4/ Source: saved business context.`;
	}
	return `A useful ${theme} post should not sound like a generic announcement.\n\nStart with the workflow friction.\nShow the proof source.\nGive one practical check.\n\nCTA: review one process before buying another tool.\n\nSource: Business Context and latest research.`;
}

function diffSummary(basePrompt: string, effectivePrompt: string): string[] {
	if (basePrompt === effectivePrompt) return ["No override differences. Effective prompt matches the base prompt."];
	const baseLength = basePrompt.length;
	const effectiveLength = effectivePrompt.length;
	const mode = effectivePrompt.includes("OPERATOR PROMPT OVERRIDE") ? "Override is appended to the base prompt." : "Override replaces or substantially changes the base prompt.";
	return [
		mode,
		`Base prompt length: ${baseLength} characters.`,
		`Effective prompt length: ${effectiveLength} characters.`,
		`Length change: ${effectiveLength - baseLength >= 0 ? "+" : ""}${effectiveLength - baseLength} characters.`,
	];
}

export function testPromptSandbox(input: {
	prompt_id: unknown;
	base_prompt?: unknown;
	mode?: unknown;
	enabled?: unknown;
	override_text?: unknown;
	sample_channel?: unknown;
}): PromptTestResult {
	const promptId = String(input.prompt_id || "").trim();
	if (!promptDefinitions.some((definition) => definition.id === promptId)) throw new Error("Unknown prompt id.");
	const basePrompt = String(input.base_prompt || "").trim();
	const mode = normalizeMode(input.mode);
	const enabled = /^(1|true|yes|on)$/i.test(String(input.enabled ?? "true"));
	const overrideText = String(input.override_text || "").trim();
	const effectivePrompt = enabled && overrideText
		? mode === "replace"
			? overrideText
			: [basePrompt, "", "OPERATOR PROMPT OVERRIDE:", overrideText].join("\n")
		: basePrompt;
	const channel = String(input.sample_channel || "linkedin").trim().toLowerCase();
	const previewOutput = sampleOutput(promptId, channel, effectivePrompt);
	return {
		prompt_id: promptId,
		sample_channel: channel,
		base_prompt: basePrompt,
		effective_prompt: effectivePrompt,
		diff_summary: diffSummary(basePrompt, effectivePrompt),
		preview_output: previewOutput,
		score: scorePromptOutput(previewOutput),
	};
}

export function logPromptAuditEvent(input: {
	prompt_id: unknown;
	job_id?: unknown;
	item_id?: unknown;
	channel?: unknown;
	title?: unknown;
	model?: unknown;
	prompt?: unknown;
	output_score?: unknown;
	notes?: unknown;
}): PromptAuditRecord {
	const promptId = String(input.prompt_id || "").trim();
	const version = getLatestPromptVersion(promptId);
	const prompt = String(input.prompt || "");
	const id = randomUUID();
	openPromptStudioDb().prepare(`
		INSERT INTO ai_prompt_audit_events (
			id, prompt_id, prompt_version_id, job_id, item_id, channel, title, model, prompt_hash, output_score, notes, created_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(
		id,
		promptId,
		version?.id || "",
		String(input.job_id || "").slice(0, 120),
		String(input.item_id || "").slice(0, 120),
		String(input.channel || "").slice(0, 40),
		String(input.title || "").slice(0, 240),
		String(input.model || "").slice(0, 120),
		createHash("sha256").update(prompt).digest("hex"),
		clampScore(Number(input.output_score) || 0),
		String(input.notes || "").slice(0, 1000),
	);
	const row = openPromptStudioDb().prepare("SELECT * FROM ai_prompt_audit_events WHERE id = ?").get(id) as Record<string, unknown> | undefined;
	const audit = auditFromRow(row);
	if (!audit) throw new Error("Prompt audit event could not be saved.");
	return audit;
}

export function getPromptAuditReport(limit = 100): PromptAuditRecord[] {
	const rows = openPromptStudioDb()
		.prepare("SELECT * FROM ai_prompt_audit_events ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(500, limit))) as Array<Record<string, unknown>>;
	return rows.map(auditFromRow).filter(Boolean) as PromptAuditRecord[];
}

export function promptOverrideIdForKimiKind(kind: string): string {
	const normalized = String(kind || "").trim();
	return normalized ? `kimi.${normalized}` : "kimi.calendar_batch";
}
