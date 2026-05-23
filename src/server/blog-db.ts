import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";
import { getLatestResearchJob } from "./research-db";

export type BlogDraftStatus = "draft" | "review" | "approved" | "sending" | "published" | "failed";

export type BlogDraft = {
	id: string;
	title: string;
	body: string;
	status: BlogDraftStatus;
	scheduled_at: string;
	persona_id: string;
	campaign: string;
	ai_model: string;
	source_kimi_job_id: string;
	source_artifact_id: string;
	source_research_job_id: string;
	image_prompt: string;
	image_media_asset_id: string;
	image_url: string;
	image_generation_status: "none" | "queued" | "running" | "complete" | "blocked" | "failed";
	image_generation_error: string;
	seo_title: string;
	meta_description: string;
	slug: string;
	natural_keywords: string;
	excerpt: string;
	source_references: string;
	source_reference_data: string;
	human_voice_score: number;
	human_voice_warnings: string;
	editorial_package: string;
	publish_readiness_score: number;
	approval_warnings: string;
	published_url: string;
	published_at: string;
	published_provider: string;
	external_id: string;
	created_at: string;
	updated_at: string;
};

export type BlogDraftInput = {
	id?: unknown;
	title?: unknown;
	body?: unknown;
	copy?: unknown;
	status?: unknown;
	scheduled_at?: unknown;
	persona_id?: unknown;
	campaign?: unknown;
	ai_model?: unknown;
	source_kimi_job_id?: unknown;
	source_artifact_id?: unknown;
	source_research_job_id?: unknown;
	image_prompt?: unknown;
	image_media_asset_id?: unknown;
	image_url?: unknown;
	image_generation_status?: unknown;
	image_generation_error?: unknown;
	seo_title?: unknown;
	meta_description?: unknown;
	slug?: unknown;
	natural_keywords?: unknown;
	excerpt?: unknown;
	source_references?: unknown;
	source_reference_data?: unknown;
	human_voice_score?: unknown;
	human_voice_warnings?: unknown;
	editorial_package?: unknown;
	publish_readiness_score?: unknown;
	approval_warnings?: unknown;
	published_url?: unknown;
	published_at?: unknown;
	published_provider?: unknown;
	external_id?: unknown;
};

type BlogDraftRow = BlogDraft;

const blogStatuses: BlogDraftStatus[] = ["draft", "review", "approved", "sending", "published", "failed"];
let db: DatabaseSync | null = null;

function ensureColumn(database: DatabaseSync, table: string, name: string, definition: string): void {
	const rows = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
	if (rows.some((row) => row.name === name)) return;
	database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition};`);
}

function openBlogDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS blog_drafts (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'review',
			scheduled_at TEXT NOT NULL DEFAULT '',
			persona_id TEXT NOT NULL DEFAULT '',
			campaign TEXT NOT NULL DEFAULT '',
			ai_model TEXT NOT NULL DEFAULT '',
			source_kimi_job_id TEXT NOT NULL DEFAULT '',
			source_artifact_id TEXT NOT NULL DEFAULT '',
			source_research_job_id TEXT NOT NULL DEFAULT '',
			image_prompt TEXT NOT NULL DEFAULT '',
			image_media_asset_id TEXT NOT NULL DEFAULT '',
			image_url TEXT NOT NULL DEFAULT '',
			image_generation_status TEXT NOT NULL DEFAULT 'none',
			image_generation_error TEXT NOT NULL DEFAULT '',
			seo_title TEXT NOT NULL DEFAULT '',
			meta_description TEXT NOT NULL DEFAULT '',
			slug TEXT NOT NULL DEFAULT '',
			natural_keywords TEXT NOT NULL DEFAULT '',
			excerpt TEXT NOT NULL DEFAULT '',
			source_references TEXT NOT NULL DEFAULT '',
			source_reference_data TEXT NOT NULL DEFAULT '',
			human_voice_score INTEGER NOT NULL DEFAULT 0,
			human_voice_warnings TEXT NOT NULL DEFAULT '',
			editorial_package TEXT NOT NULL DEFAULT '',
			publish_readiness_score INTEGER NOT NULL DEFAULT 0,
			approval_warnings TEXT NOT NULL DEFAULT '',
			published_url TEXT NOT NULL DEFAULT '',
			published_at TEXT NOT NULL DEFAULT '',
			published_provider TEXT NOT NULL DEFAULT '',
			external_id TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS blog_drafts_updated_at_idx
			ON blog_drafts (updated_at DESC);

		CREATE INDEX IF NOT EXISTS blog_drafts_schedule_idx
			ON blog_drafts (status, scheduled_at);
	`);
	ensureColumn(db, "blog_drafts", "image_prompt", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "image_media_asset_id", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "image_url", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "image_generation_status", "TEXT NOT NULL DEFAULT 'none'");
	ensureColumn(db, "blog_drafts", "image_generation_error", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "seo_title", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "meta_description", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "slug", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "natural_keywords", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "excerpt", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "source_references", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "source_reference_data", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "human_voice_score", "INTEGER NOT NULL DEFAULT 0");
	ensureColumn(db, "blog_drafts", "human_voice_warnings", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "editorial_package", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "publish_readiness_score", "INTEGER NOT NULL DEFAULT 0");
	ensureColumn(db, "blog_drafts", "approval_warnings", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "published_url", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "published_at", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "published_provider", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "blog_drafts", "external_id", "TEXT NOT NULL DEFAULT ''");

	return db;
}

function normalizeStatus(value: unknown): BlogDraftStatus {
	const status = String(value || "review").trim();
	return blogStatuses.includes(status as BlogDraftStatus) ? (status as BlogDraftStatus) : "review";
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

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function normalizeImageStatus(value: unknown): BlogDraft["image_generation_status"] {
	const status = String(value || "none").trim();
	return ["none", "queued", "running", "complete", "blocked", "failed"].includes(status)
		? (status as BlogDraft["image_generation_status"])
		: "none";
}

function draftFromRow(row: BlogDraftRow): BlogDraft {
	return {
		...row,
		status: normalizeStatus(row.status),
		image_generation_status: normalizeImageStatus(row.image_generation_status),
	};
}

export function getBlogDrafts(limit = 80): BlogDraft[] {
	const rows = openBlogDb()
		.prepare("SELECT * FROM blog_drafts ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(200, limit))) as BlogDraftRow[];
	return rows.map(draftFromRow);
}

export function getBlogDraft(id: string): BlogDraft | null {
	const row = openBlogDb().prepare("SELECT * FROM blog_drafts WHERE id = ?").get(id) as BlogDraftRow | undefined;
	return row ? draftFromRow(row) : null;
}

export function saveBlogDraft(input: BlogDraftInput): BlogDraft {
	const latestResearchId = getLatestResearchJob()?.id || "";
	const draft = {
		id: trimText(input.id, 80) || randomUUID(),
		title: trimText(input.title, 180) || "Untitled blog draft",
		body: trimText(input.body ?? input.copy, 60000),
		status: normalizeStatus(input.status),
		scheduled_at: normalizeSchedule(input.scheduled_at),
		persona_id: trimText(input.persona_id, 80),
		campaign: trimText(input.campaign, 180),
		ai_model: trimText(input.ai_model, 120) || "astro:blog-generator",
		source_kimi_job_id: trimText(input.source_kimi_job_id, 80),
		source_artifact_id: trimText(input.source_artifact_id, 80),
		source_research_job_id: trimText(input.source_research_job_id, 80) || latestResearchId,
		image_prompt: trimText(input.image_prompt, 4000),
		image_media_asset_id: trimText(input.image_media_asset_id, 80),
		image_url: trimText(input.image_url, 1000),
		image_generation_status: normalizeImageStatus(input.image_generation_status),
		image_generation_error: trimText(input.image_generation_error, 1000),
		seo_title: trimText(input.seo_title, 180),
		meta_description: trimText(input.meta_description, 240),
		slug: trimText(input.slug, 160),
		natural_keywords: trimText(input.natural_keywords, 1000),
		excerpt: trimText(input.excerpt, 500),
		source_references: trimText(input.source_references, 6000),
		source_reference_data: trimText(input.source_reference_data, 12000),
		human_voice_score: normalizeScore(input.human_voice_score),
		human_voice_warnings: trimText(input.human_voice_warnings, 3000),
		editorial_package: trimText(input.editorial_package, 90000),
		publish_readiness_score: normalizeScore(input.publish_readiness_score),
		approval_warnings: trimText(input.approval_warnings, 3000),
		published_url: trimText(input.published_url, 1000),
		published_at: trimText(input.published_at, 40),
		published_provider: trimText(input.published_provider, 120),
		external_id: trimText(input.external_id, 240),
	};

	openBlogDb().prepare(`
		INSERT INTO blog_drafts (
			id, title, body, status, scheduled_at, persona_id, campaign, ai_model,
			source_kimi_job_id, source_artifact_id, source_research_job_id,
			image_prompt, image_media_asset_id, image_url, image_generation_status, image_generation_error,
			seo_title, meta_description, slug, natural_keywords, excerpt, source_references, source_reference_data, human_voice_score, human_voice_warnings, editorial_package, publish_readiness_score, approval_warnings,
			published_url, published_at, published_provider, external_id,
			created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			title = excluded.title,
			body = excluded.body,
			status = excluded.status,
			scheduled_at = excluded.scheduled_at,
			persona_id = excluded.persona_id,
			campaign = excluded.campaign,
			ai_model = excluded.ai_model,
			source_kimi_job_id = excluded.source_kimi_job_id,
			source_artifact_id = excluded.source_artifact_id,
			source_research_job_id = excluded.source_research_job_id,
			image_prompt = excluded.image_prompt,
			image_media_asset_id = excluded.image_media_asset_id,
			image_url = excluded.image_url,
			image_generation_status = excluded.image_generation_status,
			image_generation_error = excluded.image_generation_error,
			seo_title = excluded.seo_title,
			meta_description = excluded.meta_description,
			slug = excluded.slug,
			natural_keywords = excluded.natural_keywords,
			excerpt = excluded.excerpt,
			source_references = excluded.source_references,
			source_reference_data = excluded.source_reference_data,
			human_voice_score = excluded.human_voice_score,
			human_voice_warnings = excluded.human_voice_warnings,
			editorial_package = excluded.editorial_package,
			publish_readiness_score = excluded.publish_readiness_score,
			approval_warnings = excluded.approval_warnings,
			published_url = excluded.published_url,
			published_at = excluded.published_at,
			published_provider = excluded.published_provider,
			external_id = excluded.external_id,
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
		draft.source_kimi_job_id,
		draft.source_artifact_id,
		draft.source_research_job_id,
		draft.image_prompt,
		draft.image_media_asset_id,
		draft.image_url,
		draft.image_generation_status,
		draft.image_generation_error,
		draft.seo_title,
		draft.meta_description,
		draft.slug,
		draft.natural_keywords,
		draft.excerpt,
		draft.source_references,
		draft.source_reference_data,
		draft.human_voice_score,
		draft.human_voice_warnings,
		draft.editorial_package,
		draft.publish_readiness_score,
		draft.approval_warnings,
		draft.published_url,
		draft.published_at,
		draft.published_provider,
		draft.external_id,
	);

	const saved = getBlogDraft(draft.id);
	if (!saved) throw new Error("Blog draft could not be saved.");
	return saved;
}

export function updateBlogDraft(id: string, input: BlogDraftInput): BlogDraft {
	const existing = getBlogDraft(id);
	if (!existing) throw new Error("Blog draft not found.");
	return saveBlogDraft({
		...existing,
		...input,
		id: existing.id,
	});
}

export function deleteBlogDraft(id: string): boolean {
	const result = openBlogDb().prepare("DELETE FROM blog_drafts WHERE id = ?").run(id);
	return result.changes > 0;
}

export function updateBlogDraftStatus(id: string, status: BlogDraftStatus, payload: Record<string, unknown> = {}): BlogDraft {
	const update: BlogDraftInput = { status };
	if (status === "published") {
		update.published_url = payload.result_url || payload.url;
		update.published_at = nowSql();
		update.published_provider = payload.provider;
		update.external_id = payload.external_id || payload.post_id;
	}
	return updateBlogDraft(id, update);
}
