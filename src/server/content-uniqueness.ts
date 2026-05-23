import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";

export type ContentUniquenessChannel = "blog" | "newsletter" | "linkedin" | "x" | "threads" | "unknown" | "";

export type ContentUniquenessRecord = {
	id: string;
	source: string;
	channel: ContentUniquenessChannel;
	title: string;
	body: string;
	status: string;
	created_at: string;
	fingerprint: string;
	title_key: string;
	tokens: string[];
	shingles: string[];
};

export type ContentUniquenessMatch = {
	id: string;
	source: string;
	channel: ContentUniquenessChannel;
	title: string;
	status: string;
	created_at: string;
	score: number;
	reason: string;
};

export type ContentUniquenessReport = {
	verdict: "unique" | "near_duplicate" | "duplicate";
	is_unique: boolean;
	score: number;
	fingerprint: string;
	checked_count: number;
	reason: string;
	closest_match: ContentUniquenessMatch | null;
};

type RawContentRow = {
	id?: unknown;
	source?: unknown;
	channel?: unknown;
	title?: unknown;
	body?: unknown;
	status?: unknown;
	created_at?: unknown;
};

const stopWords = new Set([
	"about",
	"above",
	"after",
	"again",
	"against",
	"also",
	"another",
	"because",
	"before",
	"being",
	"between",
	"business",
	"client",
	"could",
	"every",
	"from",
	"have",
	"into",
	"just",
	"more",
	"most",
	"need",
	"needs",
	"next",
	"other",
	"over",
	"post",
	"same",
	"should",
	"that",
	"their",
	"there",
	"these",
	"they",
	"this",
	"through",
	"what",
	"when",
	"where",
	"which",
	"with",
	"without",
	"your",
]);

function cleanText(value: unknown, limit = 90000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.trim()
		.slice(0, limit);
}

function oneLine(value: unknown, limit = 220): string {
	return cleanText(value, limit).replace(/\s+/g, " ").trim();
}

export function htmlToPlainText(value: unknown): string {
	return cleanText(value, 90000)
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

function titleKey(value: unknown): string {
	return htmlToPlainText(value)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function normalizeBody(value: unknown): string {
	return htmlToPlainText(value)
		.toLowerCase()
		.replace(/https?:\/\/\S+/g, " ")
		.replace(/[^a-z0-9]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function meaningfulTokens(title: string, body: string): string[] {
	const combined = `${titleKey(title)} ${normalizeBody(body)}`;
	return combined
		.split(/\s+/)
		.map((token) => token.trim())
		.filter((token) => token.length >= 3 && !stopWords.has(token))
		.slice(0, 1200);
}

function unique(values: string[]): string[] {
	const seen = new Set<string>();
	const output: string[] = [];
	for (const value of values) {
		if (!value || seen.has(value)) continue;
		seen.add(value);
		output.push(value);
	}
	return output;
}

function shingles(tokens: string[], size = 4): string[] {
	if (tokens.length < size) return unique(tokens);
	const output: string[] = [];
	for (let index = 0; index <= tokens.length - size; index += 1) {
		output.push(tokens.slice(index, index + size).join(" "));
	}
	return unique(output);
}

function jaccard(left: string[], right: string[]): number {
	if (!left.length || !right.length) return 0;
	const leftSet = new Set(left);
	const rightSet = new Set(right);
	let intersection = 0;
	for (const value of leftSet) {
		if (rightSet.has(value)) intersection += 1;
	}
	const union = new Set([...leftSet, ...rightSet]).size;
	return union ? intersection / union : 0;
}

function fingerprint(title: string, body: string): string {
	const normalized = `${titleKey(title)}\n${normalizeBody(body)}`;
	return createHash("sha256").update(normalized).digest("hex");
}

function normalizeChannel(value: unknown): ContentUniquenessChannel {
	const channel = String(value || "").trim().toLowerCase();
	if (channel === "blog" || channel === "newsletter" || channel === "linkedin" || channel === "x" || channel === "threads") return channel;
	if (channel === "blog_post") return "blog";
	if (channel === "social_post") return "unknown";
	return channel ? "unknown" : "";
}

export function makeContentUniquenessRecord(input: {
	id?: unknown;
	source?: unknown;
	channel?: unknown;
	title?: unknown;
	body?: unknown;
	status?: unknown;
	created_at?: unknown;
}): ContentUniquenessRecord {
	const title = oneLine(input.title, 240);
	const body = cleanText(input.body, 90000);
	const tokens = meaningfulTokens(title, body);
	return {
		id: oneLine(input.id, 120) || fingerprint(title, body).slice(0, 16),
		source: oneLine(input.source, 80) || "candidate",
		channel: normalizeChannel(input.channel),
		title,
		body,
		status: oneLine(input.status, 80),
		created_at: oneLine(input.created_at, 80),
		fingerprint: fingerprint(title, body),
		title_key: titleKey(title),
		tokens,
		shingles: shingles(tokens),
	};
}

function similarity(candidate: ContentUniquenessRecord, existing: ContentUniquenessRecord): { score: number; reason: string } {
	if (candidate.fingerprint === existing.fingerprint) {
		return { score: 1, reason: "exact title and body fingerprint" };
	}

	const tokenScore = jaccard(candidate.tokens, existing.tokens);
	const shingleScore = jaccard(candidate.shingles, existing.shingles);
	const titleScore = jaccard(candidate.title_key.split(/\s+/).filter(Boolean), existing.title_key.split(/\s+/).filter(Boolean));
	const sameTitle = candidate.title_key && candidate.title_key === existing.title_key;
	const sameChannel = candidate.channel && candidate.channel === existing.channel;
	const shortCandidate = candidate.tokens.length < 45;
	const weighted = shortCandidate
		? Math.max(tokenScore * 0.72 + titleScore * 0.28, shingleScore)
		: tokenScore * 0.42 + shingleScore * 0.46 + titleScore * 0.12;

	if (sameTitle && sameChannel) return { score: Math.max(weighted, 0.9), reason: "same title in the same channel" };
	if (sameTitle && tokenScore >= 0.38) return { score: Math.max(weighted, 0.82), reason: "same title with overlapping copy" };
	if (shingleScore >= 0.72) return { score: Math.max(weighted, shingleScore), reason: "same sentence structure or repeated sections" };
	if (tokenScore >= 0.72) return { score: Math.max(weighted, tokenScore), reason: "same core wording and topic tokens" };
	return { score: weighted, reason: "topic and phrase overlap" };
}

function thresholds(candidate: ContentUniquenessRecord): { duplicate: number; near: number } {
	if (candidate.channel === "x") return { duplicate: 0.74, near: 0.56 };
	if (candidate.tokens.length < 45) return { duplicate: 0.78, near: 0.58 };
	if (candidate.channel === "blog") return { duplicate: 0.8, near: 0.62 };
	return { duplicate: 0.82, near: 0.64 };
}

export function compareContentUniqueness(input: {
	id?: unknown;
	source?: unknown;
	channel?: unknown;
	title?: unknown;
	body?: unknown;
	status?: unknown;
	created_at?: unknown;
}, records: ContentUniquenessRecord[]): ContentUniquenessReport {
	const candidate = makeContentUniquenessRecord(input);
	const usableRecords = records.filter((record) => record.id !== candidate.id && record.tokens.length > 0);
	let best: ContentUniquenessMatch | null = null;

	for (const record of usableRecords) {
		const result = similarity(candidate, record);
		if (!best || result.score > best.score) {
			best = {
				id: record.id,
				source: record.source,
				channel: record.channel,
				title: record.title,
				status: record.status,
				created_at: record.created_at,
				score: Number(result.score.toFixed(3)),
				reason: result.reason,
			};
		}
	}

	const cutoff = thresholds(candidate);
	const score = best?.score || 0;
	const verdict = score >= cutoff.duplicate ? "duplicate" : score >= cutoff.near ? "near_duplicate" : "unique";
	return {
		verdict,
		is_unique: verdict === "unique",
		score,
		fingerprint: candidate.fingerprint,
		checked_count: usableRecords.length,
		reason: verdict === "unique" ? "No previous saved item is too similar." : best?.reason || "Too similar to previous content.",
		closest_match: best,
	};
}

export function uniquenessWarning(report: ContentUniquenessReport): string {
	if (report.verdict === "unique") {
		return `Uniqueness passed. Checked ${report.checked_count} previous item${report.checked_count === 1 ? "" : "s"}.`;
	}
	const match = report.closest_match;
	const label = match
		? `${match.source}${match.channel ? `/${match.channel}` : ""}: "${match.title || match.id}"`
		: "previous content";
	return `Uniqueness gate: ${report.verdict.replace("_", " ")} (${Math.round(report.score * 100)}%) against ${label}. ${report.reason}.`;
}

function readRows(db: DatabaseSync, sql: string): RawContentRow[] {
	try {
		return db.prepare(sql).all() as RawContentRow[];
	} catch {
		return [];
	}
}

function websitePageRows(db: DatabaseSync): RawContentRow[] {
	const rows = readRows(
		db,
		"SELECT id, pages, created_at FROM website_context_scans WHERE status = 'complete' ORDER BY datetime(created_at) DESC, rowid DESC LIMIT 3",
	) as Array<{ id?: unknown; pages?: unknown; created_at?: unknown }>;
	const output: RawContentRow[] = [];
	for (const row of rows) {
		try {
			const pages = JSON.parse(String(row.pages || "[]")) as Array<Record<string, unknown>>;
			pages
				.filter((page) => String(page.page_type || "").toLowerCase() === "blog")
				.slice(0, 40)
				.forEach((page, index) => {
					output.push({
						id: `website-${row.id || "scan"}-${index}`,
						source: "website_context",
						channel: "blog",
						title: page.title || page.url,
						body: [page.description, page.excerpt, ...(Array.isArray(page.headings) ? page.headings : [])].filter(Boolean).join(" "),
						status: "published",
						created_at: row.created_at,
					});
				});
		} catch {
			// Ignore malformed historical scan payloads.
		}
	}
	return output;
}

export function loadContentUniquenessRecords(limit = 900): ContentUniquenessRecord[] {
	const dbPath = getBusinessProfileDbPath();
	if (!existsSync(dbPath)) return [];
	const db = new DatabaseSync(dbPath, { readOnly: true });
	try {
		const rows: RawContentRow[] = [
			...readRows(db, `SELECT id, 'blog_drafts' AS source, 'blog' AS channel, title, body, status, created_at FROM blog_drafts ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ${Math.max(1, Math.min(limit, 1000))}`),
			...readRows(db, `SELECT id, 'newsletter_drafts' AS source, 'newsletter' AS channel, title, body, status, created_at FROM newsletter_drafts ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ${Math.max(1, Math.min(limit, 1000))}`),
			...readRows(db, `SELECT id, 'content_items' AS source, channel, title, body, status, created_at FROM content_items ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ${Math.max(1, Math.min(limit, 1000))}`),
			...readRows(db, `SELECT id, 'kimi_artifacts' AS source, channel, title, body, status, created_at FROM kimi_artifacts ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ${Math.max(1, Math.min(limit, 1000))}`),
			...websitePageRows(db),
		];
		return rows
			.map((row) => makeContentUniquenessRecord(row))
			.filter((record) => record.tokens.length >= 3)
			.slice(0, limit);
	} finally {
		db.close();
	}
}

export function contentHistoryAvoidanceLines(records: ContentUniquenessRecord[], limit = 18): string[] {
	return records
		.filter((record) => record.title)
		.slice(0, limit)
		.map((record) => `- ${record.channel || "content"} / ${record.source}: ${record.title}`);
}
