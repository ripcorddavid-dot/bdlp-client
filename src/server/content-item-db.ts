import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";
import { scoreContentQuality } from "./human-voice-score";
import { getLatestResearchJob } from "./research-db";

export type SocialContentChannel = "x" | "linkedin" | "threads";
export type SocialContentStatus = "draft" | "review" | "approved" | "sending" | "published" | "failed";
export type SocialImageGenerationStatus = "none" | "queued" | "running" | "complete" | "blocked" | "failed";

export type SocialContentItem = {
	id: string;
	title: string;
	body: string;
	channel: SocialContentChannel;
	status: SocialContentStatus;
	scheduled_at: string;
	persona_id: string;
	content_type: "social_post";
	campaign: string;
	ai_model: string;
	source_kimi_job_id: string;
	source_artifact_id: string;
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
	image_generation_status: SocialImageGenerationStatus;
	image_generation_error: string;
	result_url: string;
	external_id: string;
	published_at: string;
	error: string;
	created_at: string;
	updated_at: string;
};

export type SocialContentItemInput = {
	id?: unknown;
	title?: unknown;
	body?: unknown;
	copy?: unknown;
	channel?: unknown;
	status?: unknown;
	scheduled_at?: unknown;
	persona_id?: unknown;
	campaign?: unknown;
	ai_model?: unknown;
	source_kimi_job_id?: unknown;
	source_artifact_id?: unknown;
	source_research_job_id?: unknown;
	source_references?: unknown;
	source_reference_data?: unknown;
	human_voice_score?: unknown;
	human_voice_warnings?: unknown;
	publish_readiness_score?: unknown;
	approval_warnings?: unknown;
	image_prompt?: unknown;
	image_media_asset_id?: unknown;
	image_url?: unknown;
	image_generation_status?: unknown;
	image_generation_error?: unknown;
	result_url?: unknown;
	external_id?: unknown;
	published_at?: unknown;
	error?: unknown;
};

type SocialContentItemRow = SocialContentItem;

const socialChannels: SocialContentChannel[] = ["x", "linkedin", "threads"];
const socialStatuses: SocialContentStatus[] = ["draft", "review", "approved", "sending", "published", "failed"];
const socialImageStatuses: SocialImageGenerationStatus[] = ["none", "queued", "running", "complete", "blocked", "failed"];
let db: DatabaseSync | null = null;

function ensureColumn(database: DatabaseSync, table: string, name: string, definition: string): void {
	const rows = database.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
	if (rows.some((row) => row.name === name)) return;
	database.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition};`);
}

function openContentItemDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS content_items (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT 'linkedin',
			status TEXT NOT NULL DEFAULT 'review',
			scheduled_at TEXT NOT NULL DEFAULT '',
			persona_id TEXT NOT NULL DEFAULT '',
			content_type TEXT NOT NULL DEFAULT 'social_post',
			campaign TEXT NOT NULL DEFAULT '',
			ai_model TEXT NOT NULL DEFAULT '',
			source_kimi_job_id TEXT NOT NULL DEFAULT '',
			source_artifact_id TEXT NOT NULL DEFAULT '',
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
			result_url TEXT NOT NULL DEFAULT '',
			external_id TEXT NOT NULL DEFAULT '',
			published_at TEXT NOT NULL DEFAULT '',
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS content_items_updated_at_idx
			ON content_items (updated_at DESC);

		CREATE INDEX IF NOT EXISTS content_items_schedule_idx
			ON content_items (status, scheduled_at);

		CREATE INDEX IF NOT EXISTS content_items_channel_idx
			ON content_items (channel);
	`);
	ensureColumn(db, "content_items", "source_references", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "source_reference_data", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "human_voice_score", "INTEGER NOT NULL DEFAULT 0");
	ensureColumn(db, "content_items", "human_voice_warnings", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "publish_readiness_score", "INTEGER NOT NULL DEFAULT 0");
	ensureColumn(db, "content_items", "approval_warnings", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "image_prompt", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "image_media_asset_id", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "image_url", "TEXT NOT NULL DEFAULT ''");
	ensureColumn(db, "content_items", "image_generation_status", "TEXT NOT NULL DEFAULT 'none'");
	ensureColumn(db, "content_items", "image_generation_error", "TEXT NOT NULL DEFAULT ''");

	return db;
}

function normalizeChannel(value: unknown): SocialContentChannel {
	const channel = String(value || "linkedin").trim();
	return socialChannels.includes(channel as SocialContentChannel) ? (channel as SocialContentChannel) : "linkedin";
}

function normalizeStatus(value: unknown): SocialContentStatus {
	const status = String(value || "review").trim();
	return socialStatuses.includes(status as SocialContentStatus) ? (status as SocialContentStatus) : "review";
}

function normalizeImageStatus(value: unknown): SocialImageGenerationStatus {
	const status = String(value || "none").trim();
	return socialImageStatuses.includes(status as SocialImageGenerationStatus) ? (status as SocialImageGenerationStatus) : "none";
}

function normalizeSchedule(value: unknown): string {
	const raw = String(value || "").trim().replace("T", " ");
	if (!raw) return "";
	const withSeconds = raw.length === 16 ? `${raw}:00` : raw;
	return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(withSeconds) ? withSeconds : "";
}

function normalizePublishedAt(value: unknown): string {
	const raw = String(value || "").trim().replace("T", " ");
	if (!raw) return "";
	const withSeconds = raw.length === 16 ? `${raw}:00` : raw;
	return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(withSeconds) ? withSeconds : "";
}

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function normalizeScore(value: unknown): number {
	return Math.max(0, Math.min(100, Number.parseInt(String(value || "0"), 10) || 0));
}

function safeUrl(value: unknown): string {
	const raw = trimText(value, 1000);
	if (!raw) return "";

	try {
		const url = new URL(raw);
		return /^https?:$/i.test(url.protocol) ? url.toString() : "";
	} catch {
		return "";
	}
}

function safeMediaUrl(value: unknown): string {
	const raw = trimText(value, 1000);
	if (!raw) return "";
	if (raw.startsWith("/uploads/")) return raw;
	return safeUrl(raw);
}

function itemFromRow(row: SocialContentItemRow): SocialContentItem {
	return {
		...row,
		channel: normalizeChannel(row.channel),
		status: normalizeStatus(row.status),
		image_generation_status: normalizeImageStatus(row.image_generation_status),
		content_type: "social_post",
	};
}

export function getSocialContentItems(limit = 240): SocialContentItem[] {
	const rows = openContentItemDb()
		.prepare("SELECT * FROM content_items ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(500, limit))) as SocialContentItemRow[];

	return rows.map(itemFromRow);
}

export function getSocialContentItem(id: string): SocialContentItem | null {
	const row = openContentItemDb().prepare("SELECT * FROM content_items WHERE id = ?").get(id) as
		| SocialContentItemRow
		| undefined;
	return row ? itemFromRow(row) : null;
}

export function saveSocialContentItem(input: SocialContentItemInput): SocialContentItem {
	const body = trimText(input.body ?? input.copy, 30000);
	const id = trimText(input.id, 80) || randomUUID();
	const latestResearchId = getLatestResearchJob()?.id || "";
	const title = trimText(input.title, 180) || "Untitled social post";
	const channel = normalizeChannel(input.channel);
	const quality = scoreContentQuality({ title, body, channel });
	let status = normalizeStatus(input.status);
	const approvalWarnings = input.approval_warnings === undefined
		? [...quality.blockers, ...quality.warnings].join("\n")
		: trimText(input.approval_warnings, 3000);
	if (status === "approved" && quality.blockers.length > 0) {
		status = "review";
	}
	const item = {
		id,
		title,
		body,
		channel,
		status,
		scheduled_at: normalizeSchedule(input.scheduled_at),
		persona_id: trimText(input.persona_id, 80),
		content_type: "social_post" as const,
		campaign: trimText(input.campaign, 180),
		ai_model: trimText(input.ai_model, 120) || "astro:content-items",
		source_kimi_job_id: trimText(input.source_kimi_job_id, 80),
		source_artifact_id: trimText(input.source_artifact_id, 80),
		source_research_job_id: trimText(input.source_research_job_id, 80) || latestResearchId,
		source_references: trimText(input.source_references, 6000),
		source_reference_data: trimText(input.source_reference_data, 12000),
		human_voice_score: input.human_voice_score === undefined ? quality.human_voice.score : normalizeScore(input.human_voice_score),
		human_voice_warnings: input.human_voice_warnings === undefined ? quality.human_voice.warnings.join("\n") : trimText(input.human_voice_warnings, 3000),
		publish_readiness_score: input.publish_readiness_score === undefined ? quality.score : normalizeScore(input.publish_readiness_score),
		approval_warnings: approvalWarnings,
		image_prompt: trimText(input.image_prompt, 4000),
		image_media_asset_id: trimText(input.image_media_asset_id, 80),
		image_url: safeMediaUrl(input.image_url),
		image_generation_status: normalizeImageStatus(input.image_generation_status),
		image_generation_error: trimText(input.image_generation_error, 1000),
		result_url: safeUrl(input.result_url),
		external_id: trimText(input.external_id, 240),
		published_at: normalizePublishedAt(input.published_at),
		error: trimText(input.error, 1000),
	};

	openContentItemDb().prepare(`
		INSERT INTO content_items (
			id,
			title,
			body,
			channel,
			status,
			scheduled_at,
			persona_id,
			content_type,
			campaign,
			ai_model,
			source_kimi_job_id,
			source_artifact_id,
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
			result_url,
			external_id,
			published_at,
			error,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			title = excluded.title,
			body = excluded.body,
			channel = excluded.channel,
			status = excluded.status,
			scheduled_at = excluded.scheduled_at,
			persona_id = excluded.persona_id,
			content_type = excluded.content_type,
			campaign = excluded.campaign,
			ai_model = excluded.ai_model,
			source_kimi_job_id = excluded.source_kimi_job_id,
			source_artifact_id = excluded.source_artifact_id,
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
			result_url = excluded.result_url,
			external_id = excluded.external_id,
			published_at = excluded.published_at,
			error = excluded.error,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		item.id,
		item.title,
		item.body,
		item.channel,
		item.status,
		item.scheduled_at,
		item.persona_id,
		item.content_type,
		item.campaign,
		item.ai_model,
		item.source_kimi_job_id,
		item.source_artifact_id,
		item.source_research_job_id,
		item.source_references,
		item.source_reference_data,
		item.human_voice_score,
		item.human_voice_warnings,
		item.publish_readiness_score,
		item.approval_warnings,
		item.image_prompt,
		item.image_media_asset_id,
		item.image_url,
		item.image_generation_status,
		item.image_generation_error,
		item.result_url,
		item.external_id,
		item.published_at,
		item.error,
	);

	const saved = getSocialContentItem(item.id);
	if (!saved) throw new Error("Social content item could not be saved.");
	return saved;
}

export function updateSocialContentItem(id: string, input: SocialContentItemInput): SocialContentItem {
	const existing = getSocialContentItem(id);
	if (!existing) throw new Error("Social content item not found.");

	return saveSocialContentItem({
		...existing,
		...input,
		id: existing.id,
	});
}

export function updateSocialContentItemStatus(
	id: string,
	status: unknown,
	payload: Record<string, unknown> = {},
): SocialContentItem {
	const nextStatus = normalizeStatus(status);
	return updateSocialContentItem(id, {
		status: nextStatus,
		result_url: payload.result_url || payload.url,
		external_id: payload.external_id || payload.message_id || payload.post_id,
		published_at: nextStatus === "published" ? nowSql() : undefined,
		error: nextStatus === "failed" ? payload.error || payload.message : "",
	});
}

export function updateSocialContentItemImage(
	id: string,
	input: Pick<
		SocialContentItemInput,
		"image_prompt" | "image_media_asset_id" | "image_url" | "image_generation_status" | "image_generation_error"
	>,
): SocialContentItem {
	return updateSocialContentItem(id, input);
}

export function deleteSocialContentItem(id: string): boolean {
	const result = openContentItemDb().prepare("DELETE FROM content_items WHERE id = ?").run(id);
	return result.changes > 0;
}
