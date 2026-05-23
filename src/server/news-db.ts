import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { textToPoints } from "../data/bdlp";
import { getServerEnv } from "./env";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { generateResearchQueries, getLatestResearchJob } from "./research-db";

export type NewsItem = {
	id: string;
	title: string;
	summary: string;
	url: string;
	source: string;
	published_at: string;
	relevance_score: number;
	angle: string;
	status: "fresh" | "used" | "ignored";
	created_at: string;
	updated_at: string;
};

export type NewsScanRun = {
	id: string;
	status: "running" | "complete" | "failed";
	trigger: "cron" | "manual" | "startup" | "fallback";
	items_found: number;
	message: string;
	started_at: string;
	completed_at: string;
};

export type NewsSource = {
	id: string;
	label: string;
	url: string;
	source_type: "rss" | "atom" | "feed";
	notes: string;
	enabled: boolean;
	last_scanned_at: string;
	last_status: string;
	created_at: string;
	updated_at: string;
};

export type NewsSourceInput = {
	label?: unknown;
	url?: unknown;
	source_type?: unknown;
	notes?: unknown;
	enabled?: unknown;
};

type NewsItemRow = Omit<NewsItem, "relevance_score"> & {
	relevance_score: number | string;
};

type NewsScanRunRow = Omit<NewsScanRun, "items_found"> & {
	items_found: number | string;
};

type NewsSourceRow = Omit<NewsSource, "enabled"> & {
	enabled: number | string;
};

type ParsedFeedItem = {
	title: string;
	summary: string;
	url: string;
	source: string;
	published_at: string;
};

let db: DatabaseSync | null = null;
let cronStarted = false;
let scanRunning = false;

function openNewsDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS news_scan_runs (
			id TEXT PRIMARY KEY,
			status TEXT NOT NULL DEFAULT 'running',
			trigger TEXT NOT NULL DEFAULT 'manual',
			items_found INTEGER NOT NULL DEFAULT 0,
			message TEXT NOT NULL DEFAULT '',
			started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			completed_at TEXT NOT NULL DEFAULT ''
		);

		CREATE INDEX IF NOT EXISTS news_scan_runs_started_at_idx
			ON news_scan_runs (started_at DESC);

		CREATE TABLE IF NOT EXISTS news_items (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			summary TEXT NOT NULL DEFAULT '',
			url TEXT NOT NULL DEFAULT '',
			source TEXT NOT NULL DEFAULT '',
			published_at TEXT NOT NULL DEFAULT '',
			relevance_score INTEGER NOT NULL DEFAULT 50,
			angle TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'fresh',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE UNIQUE INDEX IF NOT EXISTS news_items_url_idx
			ON news_items (url);

		CREATE INDEX IF NOT EXISTS news_items_created_at_idx
			ON news_items (created_at DESC);

		CREATE TABLE IF NOT EXISTS news_sources (
			id TEXT PRIMARY KEY,
			label TEXT NOT NULL DEFAULT '',
			url TEXT NOT NULL DEFAULT '',
			source_type TEXT NOT NULL DEFAULT 'rss',
			notes TEXT NOT NULL DEFAULT '',
			enabled INTEGER NOT NULL DEFAULT 1,
			last_scanned_at TEXT NOT NULL DEFAULT '',
			last_status TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE UNIQUE INDEX IF NOT EXISTS news_sources_url_idx
			ON news_sources (url);

		CREATE INDEX IF NOT EXISTS news_sources_enabled_idx
			ON news_sources (enabled, label);
	`);

	return db;
}

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function decodeEntities(value: string): string {
	return value
		.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
		.replace(/&amp;/g, "&")
		.replace(/&quot;/g, '"')
		.replace(/&#039;/g, "'")
		.replace(/&apos;/g, "'")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/<[^>]+>/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function tagValue(block: string, tag: string): string {
	const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block);
	return match ? decodeEntities(match[1]) : "";
}

function attrValue(block: string, tag: string, attr: string): string {
	const match = new RegExp(`<${tag}[^>]*\\s${attr}=["']([^"']+)["'][^>]*>`, "i").exec(block);
	return match ? decodeEntities(match[1]) : "";
}

function normalizeDate(value: string): string {
	const parsed = value ? new Date(value) : null;
	if (!parsed || Number.isNaN(parsed.getTime())) return "";
	const pad = (item: number) => String(item).padStart(2, "0");
	return `${parsed.getFullYear()}-${pad(parsed.getMonth() + 1)}-${pad(parsed.getDate())} ${pad(parsed.getHours())}:${pad(parsed.getMinutes())}:00`;
}

function envFeedUrls(): string[] {
	return getServerEnv("BDLP_NEWS_FEED_URLS")
		.split(/[,\n]/)
		.map((item) => item.trim())
		.filter((item) => /^https?:\/\//i.test(item))
		.slice(0, 20);
}

function normalizeSourceType(value: unknown): NewsSource["source_type"] {
	const type = trimText(value, 20).toLowerCase();
	if (type === "atom") return "atom";
	if (type === "feed") return "feed";
	return "rss";
}

function normalizeEnabled(value: unknown, fallback = true): boolean {
	if (value === undefined || value === null || value === "") return fallback;
	if (typeof value === "boolean") return value;
	const raw = trimText(value, 20).toLowerCase();
	return !["0", "false", "no", "off", "paused", "disabled"].includes(raw);
}

function normalizeSourceUrl(value: unknown): string {
	const raw = trimText(value, 1000);
	let parsed: URL;
	try {
		parsed = new URL(raw);
	} catch {
		throw new Error("Use a valid RSS or Atom feed URL.");
	}

	if (!["http:", "https:"].includes(parsed.protocol)) {
		throw new Error("News source URLs must start with http:// or https://.");
	}

	const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
	const blockedHosts = new Set(["localhost", "0.0.0.0", "::1"]);
	const blockedIp =
		/^127\./.test(hostname) ||
		/^10\./.test(hostname) ||
		/^192\.168\./.test(hostname) ||
		/^169\.254\./.test(hostname) ||
		/^172\.(1[6-9]|2\d|3[01])\./.test(hostname);

	if (blockedHosts.has(hostname) || blockedIp || hostname.endsWith(".local")) {
		throw new Error("Local or private network news sources are not allowed.");
	}

	parsed.hash = "";
	return parsed.toString();
}

function sourceFromUrl(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./i, "");
	} catch {
		return "configured feed";
	}
}

function sourceLabelFromUrl(url: string): string {
	return sourceFromUrl(url)
		.split(".")
		.filter(Boolean)
		.slice(0, 2)
		.map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
		.join(" ");
}

function sourceFromRow(row: NewsSourceRow): NewsSource {
	const sourceType = normalizeSourceType(row.source_type);
	return {
		...row,
		source_type: sourceType,
		enabled: Number(row.enabled) === 1,
	};
}

function getNewsSourceByUrl(url: string): NewsSource | null {
	const row = openNewsDb().prepare("SELECT * FROM news_sources WHERE url = ?").get(url) as NewsSourceRow | undefined;
	return row ? sourceFromRow(row) : null;
}

export function getNewsSource(id: string): NewsSource | null {
	const row = openNewsDb().prepare("SELECT * FROM news_sources WHERE id = ?").get(id) as NewsSourceRow | undefined;
	return row ? sourceFromRow(row) : null;
}

export function getNewsSources(limit = 50, includeDisabled = true): NewsSource[] {
	const safeLimit = Math.max(1, Math.min(100, limit));
	const sql = includeDisabled
		? "SELECT * FROM news_sources ORDER BY enabled DESC, lower(label) ASC, datetime(created_at) DESC LIMIT ?"
		: "SELECT * FROM news_sources WHERE enabled = 1 ORDER BY lower(label) ASC, datetime(created_at) DESC LIMIT ?";
	const rows = openNewsDb().prepare(sql).all(safeLimit) as NewsSourceRow[];
	return rows.map(sourceFromRow);
}

export function getEnabledNewsSources(limit = 50): NewsSource[] {
	return getNewsSources(limit, false);
}

export function getNewsSourceUrls(): string[] {
	const urls = [...envFeedUrls(), ...getEnabledNewsSources(50).map((source) => source.url)];
	return Array.from(new Set(urls)).slice(0, 60);
}

export function saveNewsSource(input: NewsSourceInput): NewsSource {
	const url = normalizeSourceUrl(input.url);
	const label = trimText(input.label, 120) || sourceLabelFromUrl(url);
	const sourceType = normalizeSourceType(input.source_type);
	const notes = trimText(input.notes, 500);
	const enabled = normalizeEnabled(input.enabled, true) ? 1 : 0;

	openNewsDb().prepare(`
		INSERT INTO news_sources (
			id,
			label,
			url,
			source_type,
			notes,
			enabled,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(url) DO UPDATE SET
			label = excluded.label,
			source_type = excluded.source_type,
			notes = excluded.notes,
			enabled = excluded.enabled,
			updated_at = CURRENT_TIMESTAMP
	`).run(randomUUID(), label, url, sourceType, notes, enabled);

	const saved = getNewsSourceByUrl(url);
	if (!saved) throw new Error("News source could not be saved.");
	return saved;
}

export function updateNewsSource(id: string, input: NewsSourceInput): NewsSource {
	const existing = getNewsSource(id);
	if (!existing) throw new Error("News source not found.");

	const url = input.url === undefined ? existing.url : normalizeSourceUrl(input.url);
	const label = trimText(input.label ?? existing.label, 120) || sourceLabelFromUrl(url);
	const sourceType = input.source_type === undefined ? existing.source_type : normalizeSourceType(input.source_type);
	const notes = trimText(input.notes ?? existing.notes, 500);
	const enabled = normalizeEnabled(input.enabled, existing.enabled) ? 1 : 0;

	openNewsDb().prepare(`
		UPDATE news_sources
		SET label = ?, url = ?, source_type = ?, notes = ?, enabled = ?, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?
	`).run(label, url, sourceType, notes, enabled, id);

	const saved = getNewsSource(id);
	if (!saved) throw new Error("News source could not be updated.");
	return saved;
}

export function deleteNewsSource(id: string): boolean {
	const result = openNewsDb().prepare("DELETE FROM news_sources WHERE id = ?").run(id);
	return result.changes > 0;
}

function markNewsSourceScanned(url: string, status: string): void {
	openNewsDb().prepare(`
		UPDATE news_sources
		SET last_scanned_at = CURRENT_TIMESTAMP,
			last_status = ?,
			updated_at = CURRENT_TIMESTAMP
		WHERE url = ?
	`).run(trimText(status, 240), url);
}

function scoreItem(item: ParsedFeedItem): number {
	const profile = getBusinessProfile();
	const haystack = `${item.title} ${item.summary}`.toLowerCase();
	const terms = [
		profile.industry,
		profile.target_region,
		...textToPoints(profile.target_segments),
		...textToPoints(profile.buying_triggers),
		...textToPoints(profile.lead_signal_taxonomy),
	]
		.map((term) => term.toLowerCase())
		.filter(Boolean)
		.slice(0, 18);
	const matches = terms.filter((term) => haystack.includes(term)).length;
	return Math.max(35, Math.min(100, 55 + matches * 8));
}

function angleForItem(item: ParsedFeedItem): string {
	const profile = getBusinessProfile();
	const audience = textToPoints(profile.target_segments)[0] || "the audience";
	return `Use this as a timely angle for ${audience}: explain what changed, why it matters, and one practical decision the reader can make without turning it into a pitch.`;
}

function parseFeed(xml: string, sourceUrl: string): ParsedFeedItem[] {
	const source = sourceFromUrl(sourceUrl);
	const itemBlocks = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
	const entryBlocks = xml.match(/<entry[\s\S]*?<\/entry>/gi) || [];
	const blocks = itemBlocks.length ? itemBlocks : entryBlocks;

	return blocks
		.slice(0, 24)
		.map((block) => {
			const title = tagValue(block, "title");
			const summary = tagValue(block, "description") || tagValue(block, "summary") || tagValue(block, "content");
			const url = tagValue(block, "link") || attrValue(block, "link", "href");
			const published_at = normalizeDate(tagValue(block, "pubDate") || tagValue(block, "published") || tagValue(block, "updated"));
			return {
				title: trimText(title, 240),
				summary: trimText(summary, 900),
				url: trimText(url, 1000),
				source,
				published_at,
			};
		})
		.filter((item) => item.title && item.url);
}

async function fetchFeed(url: string): Promise<ParsedFeedItem[]> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), 12000);

	try {
		const response = await fetch(url, {
			headers: {
				"User-Agent": "BDLP Astro News Scanner/1.0",
				Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
			},
			signal: controller.signal,
		});
		if (!response.ok) return [];
		return parseFeed(await response.text(), url);
	} catch {
		return [];
	} finally {
		clearTimeout(timeout);
	}
}

function fallbackNewsItems(): ParsedFeedItem[] {
	const profile = getBusinessProfile();
	const latestResearch = getLatestResearchJob();
	const researchItems = latestResearch?.brief?.sections?.["messaging-angles"]?.items || [];
	const queryItems = generateResearchQueries(profile);
	const seeds = [...researchItems, ...queryItems].slice(0, 8);
	const today = nowSql();

	return (seeds.length ? seeds : [`${profile.industry || "Market"} buyer expectations`, "proof-led content planning"]).map(
		(seed, index) => ({
			title: trimText(seed, 180),
			summary: "Local fallback news signal. Add preferred sources on Industry News or set BDLP_NEWS_FEED_URLS to scan real RSS/Atom feeds daily.",
			url: `bdlp://local-news-signal/${index + 1}`,
			source: "local research fallback",
			published_at: today,
		}),
	);
}

function itemFromRow(row: NewsItemRow): NewsItem {
	return {
		...row,
		relevance_score: Number(row.relevance_score) || 0,
		status: ["fresh", "used", "ignored"].includes(row.status) ? (row.status as NewsItem["status"]) : "fresh",
	};
}

function runFromRow(row: NewsScanRunRow): NewsScanRun {
	return {
		...row,
		items_found: Number(row.items_found) || 0,
		status: ["running", "complete", "failed"].includes(row.status) ? (row.status as NewsScanRun["status"]) : "failed",
		trigger: ["cron", "manual", "startup", "fallback"].includes(row.trigger)
			? (row.trigger as NewsScanRun["trigger"])
			: "manual",
	};
}

function saveNewsItem(item: ParsedFeedItem): void {
	openNewsDb().prepare(`
		INSERT INTO news_items (
			id,
			title,
			summary,
			url,
			source,
			published_at,
			relevance_score,
			angle,
			status,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'fresh', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(url) DO UPDATE SET
			title = excluded.title,
			summary = excluded.summary,
			source = excluded.source,
			published_at = excluded.published_at,
			relevance_score = excluded.relevance_score,
			angle = excluded.angle,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		randomUUID(),
		item.title,
		item.summary,
		item.url,
		item.source,
		item.published_at,
		scoreItem(item),
		angleForItem(item),
	);
}

function createScanRun(trigger: NewsScanRun["trigger"]): NewsScanRun {
	const id = randomUUID();
	openNewsDb().prepare(`
		INSERT INTO news_scan_runs (id, status, trigger, started_at)
		VALUES (?, 'running', ?, CURRENT_TIMESTAMP)
	`).run(id, trigger);

	const run = getNewsScanRun(id);
	if (!run) throw new Error("News scan run could not be created.");
	return run;
}

function updateScanRun(id: string, values: Partial<NewsScanRun>): NewsScanRun {
	openNewsDb().prepare(`
		UPDATE news_scan_runs
		SET status = ?, items_found = ?, message = ?, completed_at = ?
		WHERE id = ?
	`).run(values.status || "complete", values.items_found || 0, trimText(values.message, 1000), nowSql(), id);

	const run = getNewsScanRun(id);
	if (!run) throw new Error("News scan run could not be updated.");
	return run;
}

export function getNewsScanRun(id: string): NewsScanRun | null {
	const row = openNewsDb().prepare("SELECT * FROM news_scan_runs WHERE id = ?").get(id) as NewsScanRunRow | undefined;
	return row ? runFromRow(row) : null;
}

export function getLatestNewsScanRun(): NewsScanRun | null {
	const row = openNewsDb()
		.prepare("SELECT * FROM news_scan_runs ORDER BY datetime(started_at) DESC, rowid DESC LIMIT 1")
		.get() as NewsScanRunRow | undefined;
	return row ? runFromRow(row) : null;
}

export function getFreshNewsItems(limit = 12): NewsItem[] {
	const rows = openNewsDb()
		.prepare("SELECT * FROM news_items ORDER BY relevance_score DESC, datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as NewsItemRow[];

	return rows.map(itemFromRow);
}

export async function runNewsScan(trigger: NewsScanRun["trigger"] = "manual"): Promise<NewsScanRun> {
	if (scanRunning) return getLatestNewsScanRun() || createScanRun("fallback");
	scanRunning = true;
	const run = createScanRun(trigger);

	try {
		const urls = getNewsSourceUrls();
		let usedFallback = false;
		let fetched: ParsedFeedItem[] = [];
		if (urls.length) {
			const results = await Promise.all(
				urls.map(async (url) => {
					const items = await fetchFeed(url);
					markNewsSourceScanned(url, items.length ? `ok: ${items.length} item(s)` : "no items returned");
					return items;
				}),
			);
			fetched = results.flat();
			if (!fetched.length) {
				usedFallback = true;
				fetched = fallbackNewsItems();
			}
		} else {
			usedFallback = true;
			fetched = fallbackNewsItems();
		}
		const unique = new Map<string, ParsedFeedItem>();

		for (const item of fetched) {
			unique.set(item.url, item);
		}

		for (const item of unique.values()) {
			saveNewsItem(item);
		}

		const sourceMessage = urls.length
			? usedFallback
				? `Scanned ${urls.length} preferred/env feed(s), but no feed items returned. Local research fallback signals were refreshed.`
				: `Scanned ${urls.length} preferred/env feed(s).`
			: "No preferred sources or BDLP_NEWS_FEED_URLS configured, so local research fallback signals were refreshed.";
		return updateScanRun(run.id, {
			status: "complete",
			items_found: unique.size,
			message: sourceMessage,
		});
	} catch (error) {
		return updateScanRun(run.id, {
			status: "failed",
			items_found: 0,
			message: error instanceof Error ? error.message : "News scan failed.",
		});
	} finally {
		scanRunning = false;
	}
}

export async function runDailyNewsScanIfDue(trigger: NewsScanRun["trigger"] = "cron"): Promise<NewsScanRun | null> {
	const latest = getLatestNewsScanRun();
	const today = nowSql().slice(0, 10);
	if (latest?.status === "complete" && latest.completed_at.startsWith(today)) return latest;
	return runNewsScan(trigger);
}

export function ensureDailyNewsCron(): void {
	if (cronStarted) return;
	cronStarted = true;
	void runDailyNewsScanIfDue("startup");
	const timer = setInterval(() => {
		void runDailyNewsScanIfDue("cron");
	}, 60 * 60 * 1000);
	timer.unref?.();
}
