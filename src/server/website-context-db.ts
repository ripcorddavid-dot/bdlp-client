import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";

export type WebsitePageSummary = {
	url: string;
	title: string;
	description: string;
	headings: string[];
	excerpt: string;
	page_type: "home" | "service" | "blog" | "case_study" | "about" | "contact" | "legal" | "other";
};

export type WebsiteContextScan = {
	id: string;
	domain: string;
	start_url: string;
	final_url: string;
	status: "running" | "complete" | "failed";
	pages_scanned: number;
	brand_voice: string;
	brand_narrative: string;
	services: string;
	colors: string[];
	fonts: string[];
	style_notes: string;
	content_themes: string;
	important_context: string;
	ctas: string[];
	pages: WebsitePageSummary[];
	raw_excerpt: string;
	error: string;
	created_at: string;
	updated_at: string;
	completed_at: string;
};

export type WebsiteContextInput = {
	domain?: unknown;
};

type WebsiteContextRow = Omit<WebsiteContextScan, "pages_scanned" | "colors" | "fonts" | "ctas" | "pages"> & {
	pages_scanned: number | string;
	colors: string;
	fonts: string;
	ctas: string;
	pages: string;
};

type FetchedPage = {
	url: string;
	html: string;
	text: string;
	summary: WebsitePageSummary;
};

type LinkTarget = {
	url: string;
	label: string;
	score: number;
};

const WEBSITE_CRAWL_PAGE_LIMIT = 250;
const SITEMAP_URL_LIMIT = 250;
const CRAWL_BATCH_SIZE = 4;

let db: DatabaseSync | null = null;

function openWebsiteContextDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS website_context_scans (
			id TEXT PRIMARY KEY,
			domain TEXT NOT NULL DEFAULT '',
			start_url TEXT NOT NULL DEFAULT '',
			final_url TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'running',
			pages_scanned INTEGER NOT NULL DEFAULT 0,
			brand_voice TEXT NOT NULL DEFAULT '',
			brand_narrative TEXT NOT NULL DEFAULT '',
			services TEXT NOT NULL DEFAULT '',
			colors TEXT NOT NULL DEFAULT '[]',
			fonts TEXT NOT NULL DEFAULT '[]',
			style_notes TEXT NOT NULL DEFAULT '',
			content_themes TEXT NOT NULL DEFAULT '',
			important_context TEXT NOT NULL DEFAULT '',
			ctas TEXT NOT NULL DEFAULT '[]',
			pages TEXT NOT NULL DEFAULT '[]',
			raw_excerpt TEXT NOT NULL DEFAULT '',
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			completed_at TEXT NOT NULL DEFAULT ''
		);

		CREATE INDEX IF NOT EXISTS website_context_scans_created_at_idx
			ON website_context_scans (created_at DESC);

		CREATE INDEX IF NOT EXISTS website_context_scans_status_idx
			ON website_context_scans (status, created_at DESC);
	`);

	return db;
}

function cleanText(value: unknown, limit = 6000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/[ \t]{2,}/g, " ")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, limit);
}

function oneLine(value: unknown, limit = 280): string {
	return cleanText(value, limit).replace(/\s+/g, " ").trim();
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
	if (!value) return fallback;
	try {
		return JSON.parse(value) as T;
	} catch {
		return fallback;
	}
}

function nowSql(): string {
	const date = new Date();
	const pad = (item: number) => String(item).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function decodeEntities(value: string): string {
	return value
		.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, '"')
		.replace(/&#039;/gi, "'")
		.replace(/&apos;/gi, "'")
		.replace(/&lt;/gi, "<")
		.replace(/&gt;/gi, ">")
		.replace(/\s+/g, " ")
		.trim();
}

function stripTags(value: string): string {
	return decodeEntities(value.replace(/<[^>]+>/g, " "));
}

function htmlToText(value: string): string {
	return stripTags(
		value
			.replace(/<style[\s\S]*?<\/style>/gi, " ")
			.replace(/<script[\s\S]*?<\/script>/gi, " ")
			.replace(/<noscript[\s\S]*?<\/noscript>/gi, " "),
	);
}

function isBlockedHostname(hostname: string): boolean {
	const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
	const blockedHosts = new Set(["localhost", "0.0.0.0", "::1"]);
	return (
		blockedHosts.has(host) ||
		host.endsWith(".local") ||
		/^127\./.test(host) ||
		/^10\./.test(host) ||
		/^192\.168\./.test(host) ||
		/^169\.254\./.test(host) ||
		/^172\.(1[6-9]|2\d|3[01])\./.test(host)
	);
}

function assertPublicUrl(url: URL): void {
	if (!["http:", "https:"].includes(url.protocol)) {
		throw new Error("Website URL must start with http:// or https://.");
	}
	if (url.username || url.password) {
		throw new Error("Website URL must not include usernames or passwords.");
	}
	if (isBlockedHostname(url.hostname)) {
		throw new Error("Local or private network websites cannot be scraped.");
	}
}

function normalizeStartUrl(value: unknown): URL {
	let raw = oneLine(value, 1000);
	if (!raw) throw new Error("Add the business website domain first.");
	if (!/^https?:\/\//i.test(raw)) raw = `https://${raw.replace(/^\/+/, "")}`;
	const url = new URL(raw);
	assertPublicUrl(url);
	url.hash = "";
	return url;
}

function sameSite(left: URL, right: URL): boolean {
	const clean = (value: string) => value.toLowerCase().replace(/^www\./, "");
	return clean(left.hostname) === clean(right.hostname);
}

function isLikelyHtmlPage(url: URL): boolean {
	return !/\.(pdf|docx?|xlsx?|pptx?|zip|rar|jpg|jpeg|png|gif|webp|svg|mp4|mp3|avi|mov)$/i.test(url.pathname);
}

function crawlKey(url: URL): string {
	const clean = new URL(url.toString());
	clean.hash = "";
	clean.search = "";
	clean.pathname = clean.pathname.replace(/\/+$/, "") || "/";
	return `${clean.origin}${clean.pathname}`.toLowerCase();
}

function canonicalCrawlUrl(url: URL): URL {
	const clean = new URL(url.toString());
	clean.hash = "";
	clean.search = "";
	clean.pathname = clean.pathname.replace(/\/{2,}/g, "/") || "/";
	return clean;
}

function isCrawlableSameSitePage(url: URL, rootUrl: URL): boolean {
	if (!sameSite(url, rootUrl) || !isLikelyHtmlPage(url)) return false;
	const path = url.pathname.toLowerCase();
	if (/\/(wp-admin|wp-json|xmlrpc\.php|wp-login\.php|feed|feeds|rss|atom)(\/|$)/i.test(path)) return false;
	if (/\/(cart|checkout|my-account|account|login|logout|register)(\/|$)/i.test(path)) return false;
	if (/\.(xml|json|txt)$/i.test(path)) return false;
	return true;
}

async function fetchText(url: URL, accept: string, timeoutMs = 12000): Promise<{ url: URL; text: string; contentType: string }> {
	assertPublicUrl(url);
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), timeoutMs);

	try {
		const response = await fetch(url, {
			headers: {
				"User-Agent": "BDLP Astro Website Context Scanner/1.0",
				Accept: accept,
			},
			signal: controller.signal,
		});
		const finalUrl = new URL(response.url || url.toString());
		assertPublicUrl(finalUrl);
		if (!response.ok) throw new Error(`Could not fetch ${url.hostname}: HTTP ${response.status}`);
		const text = await response.text();
		return {
			url: finalUrl,
			text: text.slice(0, 1_200_000),
			contentType: response.headers.get("content-type") || "",
		};
	} finally {
		clearTimeout(timeout);
	}
}

function metaValue(html: string, key: string): string {
	const pattern = new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]+content=["']([^"']+)["'][^>]*>`, "i");
	const reverse = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${key}["'][^>]*>`, "i");
	return decodeEntities(pattern.exec(html)?.[1] || reverse.exec(html)?.[1] || "");
}

function tagValue(html: string, tag: string): string {
	const match = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i").exec(html);
	return match ? stripTags(match[1]) : "";
}

function tagValues(html: string, tag: string, limit = 20): string[] {
	const pattern = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "gi");
	const output: string[] = [];
	let match: RegExpExecArray | null;

	while ((match = pattern.exec(html)) && output.length < limit) {
		const text = oneLine(stripTags(match[1]), 180);
		if (text) output.push(text);
	}

	return output;
}

function pageSummary(url: string, html: string, text: string): WebsitePageSummary {
	const title = oneLine(tagValue(html, "title"), 180);
	const description = oneLine(metaValue(html, "description") || metaValue(html, "og:description"), 320);
	const headings = [...tagValues(html, "h1", 8), ...tagValues(html, "h2", 14), ...tagValues(html, "h3", 10)]
		.map((heading) => oneLine(heading, 160))
		.filter(Boolean);
	return {
		url,
		title,
		description,
		headings: uniqueStrings(headings, 18),
		excerpt: cleanText(text, 900),
		page_type: classifyPageType(url, title, headings, text),
	};
}

function classifyPageType(url: string, title: string, headings: string[], text: string): WebsitePageSummary["page_type"] {
	const path = new URL(url).pathname.toLowerCase();
	const structuralHaystack = `${path} ${title} ${headings.join(" ")}`.toLowerCase();
	const bodyHaystack = `${structuralHaystack} ${text.slice(0, 600)}`.toLowerCase();
	if (path === "/" || /^\/(home)?$/i.test(path)) return "home";
	if (/\/(blog|article|news|insight|insights|resources|guide|guides|post)s?(\/|$)/i.test(path)) return "blog";
	if (/\b(blog|article|news|insight|insights|resources|guide|guides)\b/i.test(`${title} ${headings.slice(0, 3).join(" ")}`)) return "blog";
	if (/\b(case-stud|case stud|results|portfolio|our work)\b/.test(bodyHaystack)) return "case_study";
	if (/\b(service|services|solution|solutions|treatment|treatments|what-we-do|what we do)\b/.test(bodyHaystack)) return "service";
	if (/\b(about|team|story|company|who-we-are|who we are)\b/.test(bodyHaystack)) return "about";
	if (/\b(contact|book|consult|appointment|enquire|inquire)\b/.test(bodyHaystack)) return "contact";
	if (/\b(privacy|terms|cookie|legal|disclaimer)\b/.test(bodyHaystack)) return "legal";
	return "other";
}

async function fetchHtmlPage(url: URL): Promise<FetchedPage> {
	const fetched = await fetchText(url, "text/html,application/xhtml+xml,application/xml;q=0.8,*/*;q=0.5");
	if (fetched.contentType && !/(text\/html|application\/xhtml|application\/xml|text\/plain)/i.test(fetched.contentType)) {
		throw new Error(`The URL did not return an HTML page: ${fetched.contentType}`);
	}
	const text = htmlToText(fetched.text);
	return {
		url: fetched.url.toString(),
		html: fetched.text,
		text,
		summary: pageSummary(fetched.url.toString(), fetched.text, text),
	};
}

function linkScore(url: URL, label: string): number {
	const haystack = `${url.pathname} ${label}`.toLowerCase();
	let score = 0;
	if (/\b(service|services|offer|offering|solution|solutions|treatment|treatments)\b/.test(haystack)) score += 9;
	if (/\b(blog|article|news|insight|insights|resources|guide|guides)\b/.test(haystack)) score += 8;
	if (/\b(about|team|story|company|who-we-are)\b/.test(haystack)) score += 7;
	if (/\b(case|work|results|portfolio|clients|testimonials|reviews)\b/.test(haystack)) score += 6;
	if (/\b(pricing|packages|plans)\b/.test(haystack)) score += 4;
	if (/\b(contact|book|consult|demo)\b/.test(haystack)) score += 3;
	if (url.pathname.split("/").filter(Boolean).length <= 2) score += 1;
	return score;
}

function extractInternalLinks(html: string, baseUrl: URL, rootUrl: URL, limit = WEBSITE_CRAWL_PAGE_LIMIT): LinkTarget[] {
	const pattern = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
	const seen = new Set<string>();
	const output: LinkTarget[] = [];
	let match: RegExpExecArray | null;

	while ((match = pattern.exec(html))) {
		const href = decodeEntities(match[1] || "");
		if (!href || /^(mailto|tel|javascript):/i.test(href)) continue;

		let url: URL;
		try {
			url = canonicalCrawlUrl(new URL(href, baseUrl));
			assertPublicUrl(url);
		} catch {
			continue;
		}

		if (!isCrawlableSameSitePage(url, rootUrl)) continue;

		const key = crawlKey(url);
		if (seen.has(key) || key === crawlKey(baseUrl)) continue;
		seen.add(key);

		const label = oneLine(stripTags(match[2] || ""), 120);
		const score = linkScore(url, label);
		output.push({ url: url.toString(), label, score });
	}

	return output.sort((left, right) => right.score - left.score).slice(0, limit);
}

function extractPriorityLinks(html: string, baseUrl: URL, rootUrl: URL, limit = 40): LinkTarget[] {
	return extractInternalLinks(html, baseUrl, rootUrl, WEBSITE_CRAWL_PAGE_LIMIT)
		.filter((link) => link.score > 0)
		.slice(0, limit);
}

function sitemapCandidates(rootUrl: URL): URL[] {
	return ["/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml"].map((pathname) => new URL(pathname, rootUrl.origin));
}

function extractSitemapLocs(xml: string): string[] {
	const output: string[] = [];
	const pattern = /<loc[^>]*>([\s\S]*?)<\/loc>/gi;
	let match: RegExpExecArray | null;

	while ((match = pattern.exec(xml)) && output.length < SITEMAP_URL_LIMIT) {
		const loc = decodeEntities(stripTags(match[1] || ""));
		if (loc) output.push(loc);
	}

	return uniqueStrings(output, SITEMAP_URL_LIMIT);
}

async function robotsSitemapUrls(rootUrl: URL): Promise<URL[]> {
	try {
		const robotsUrl = new URL("/robots.txt", rootUrl.origin);
		const robots = await fetchText(robotsUrl, "text/plain,*/*;q=0.5", 6000);
		const urls: URL[] = [];
		for (const line of robots.text.split(/\r?\n/)) {
			const match = /^sitemap:\s*(.+)$/i.exec(line.trim());
			if (!match) continue;
			try {
				const url = new URL(match[1].trim());
				assertPublicUrl(url);
				if (sameSite(url, rootUrl)) urls.push(url);
			} catch {
				// Ignore malformed robots.txt sitemap hints.
			}
		}
		return urls;
	} catch {
		return [];
	}
}

async function readSitemapTargets(
	sitemapUrl: URL,
	rootUrl: URL,
	seenSitemaps: Set<string>,
	depth = 0,
): Promise<LinkTarget[]> {
	const key = sitemapUrl.toString();
	if (seenSitemaps.has(key) || seenSitemaps.size >= 30) return [];
	seenSitemaps.add(key);

	try {
		const response = await fetchText(sitemapUrl, "application/xml,text/xml,*/*;q=0.5", 9000);
		const locs = extractSitemapLocs(response.text);
		const pageTargets: LinkTarget[] = [];
		const nestedSitemaps: URL[] = [];

		for (const loc of locs) {
			try {
				const url = canonicalCrawlUrl(new URL(loc));
				assertPublicUrl(url);
				if (!sameSite(url, rootUrl)) continue;
				if (/\.xml(\.gz)?$/i.test(url.pathname) && depth < 2) {
					nestedSitemaps.push(url);
					continue;
				}
				if (isCrawlableSameSitePage(url, rootUrl)) {
					pageTargets.push({
						url: url.toString(),
						label: url.pathname.split("/").filter(Boolean).join(" ") || "Home",
						score: linkScore(url, "sitemap") + 2,
					});
				}
			} catch {
				// Ignore malformed sitemap entries.
			}
		}

		for (const child of nestedSitemaps.slice(0, 20)) {
			if (pageTargets.length >= SITEMAP_URL_LIMIT) break;
			pageTargets.push(...(await readSitemapTargets(child, rootUrl, seenSitemaps, depth + 1)));
		}

		return pageTargets.slice(0, SITEMAP_URL_LIMIT);
	} catch {
		return [];
	}
}

async function discoverSitemapTargets(rootUrl: URL): Promise<LinkTarget[]> {
	const candidates = uniqueStrings(
		[...(await robotsSitemapUrls(rootUrl)), ...sitemapCandidates(rootUrl)].map((url) => url.toString()),
		20,
	).map((url) => new URL(url));
	const seenSitemaps = new Set<string>();
	const targetLists = await Promise.all(candidates.map((sitemapUrl) => readSitemapTargets(sitemapUrl, rootUrl, seenSitemaps)));
	return uniqueTargets(targetLists.flat(), SITEMAP_URL_LIMIT);
}

function uniqueTargets(items: LinkTarget[], limit = WEBSITE_CRAWL_PAGE_LIMIT): LinkTarget[] {
	const seen = new Set<string>();
	const output: LinkTarget[] = [];

	for (const item of items) {
		try {
			const url = new URL(item.url);
			const key = crawlKey(url);
			if (seen.has(key)) continue;
			seen.add(key);
			output.push({ ...item, url: canonicalCrawlUrl(url).toString() });
			if (output.length >= limit) break;
		} catch {
			// Ignore malformed links.
		}
	}

	return output;
}

function stylesheetUrls(html: string, pageUrl: URL, limit = 6): URL[] {
	const pattern = /<link\b[^>]*rel=["'][^"']*stylesheet[^"']*["'][^>]*href=["']([^"']+)["'][^>]*>/gi;
	const reverse = /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["'][^"']*stylesheet[^"']*["'][^>]*>/gi;
	const output: URL[] = [];
	const seen = new Set<string>();

	for (const regex of [pattern, reverse]) {
		let match: RegExpExecArray | null;
		while ((match = regex.exec(html)) && output.length < limit) {
			try {
				const url = new URL(decodeEntities(match[1] || ""), pageUrl);
				assertPublicUrl(url);
				if (!sameSite(url, pageUrl) && !/^(fonts\.googleapis\.com|fonts\.gstatic\.com)$/i.test(url.hostname)) continue;
				if (seen.has(url.toString())) continue;
				seen.add(url.toString());
				output.push(url);
			} catch {
				// Ignore malformed stylesheet URLs.
			}
		}
	}

	return output;
}

function inlineStyles(html: string): string {
	const styles: string[] = [];
	const pattern = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
	let match: RegExpExecArray | null;
	while ((match = pattern.exec(html)) && styles.length < 10) {
		styles.push(match[1]);
	}
	return styles.join("\n");
}

async function collectCss(pages: FetchedPage[]): Promise<string> {
	const cssBlocks = pages.map((page) => inlineStyles(page.html)).filter(Boolean);
	const urls = uniqueStrings(
		pages.flatMap((page) => stylesheetUrls(page.html, new URL(page.url)).map((url) => url.toString())),
		8,
	).map((url) => new URL(url));

	const remote = await Promise.all(
		urls.map(async (url) => {
			try {
				const result = await fetchText(url, "text/css,*/*;q=0.4", 9000);
				return result.text.slice(0, 180_000);
			} catch {
				return "";
			}
		}),
	);

	return [...cssBlocks, ...remote].filter(Boolean).join("\n");
}

function rgbToHex(red: number, green: number, blue: number): string {
	const clamp = (value: number) => Math.max(0, Math.min(255, value));
	return `#${[clamp(red), clamp(green), clamp(blue)].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

function normalizeHexColor(value: string): string {
	const raw = value.toLowerCase();
	if (/^#[0-9a-f]{3}$/.test(raw)) {
		return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
	}
	return raw.slice(0, 7);
}

function extractColors(source: string): string[] {
	const counts = new Map<string, number>();
	const add = (color: string) => {
		counts.set(color, (counts.get(color) || 0) + 1);
	};
	const neutral = new Set(["#ffffff", "#000000", "#f5f5f5", "#eeeeee", "#111111", "#222222"]);
	const hexPattern = /#[0-9a-f]{3,8}\b/gi;
	const rgbPattern = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})/gi;
	let match: RegExpExecArray | null;

	while ((match = hexPattern.exec(source))) {
		add(normalizeHexColor(match[0]));
	}

	while ((match = rgbPattern.exec(source))) {
		add(rgbToHex(Number(match[1]), Number(match[2]), Number(match[3])));
	}

	return [...counts.entries()]
		.sort((left, right) => {
			const leftNeutral = neutral.has(left[0]) ? 1 : 0;
			const rightNeutral = neutral.has(right[0]) ? 1 : 0;
			return leftNeutral - rightNeutral || right[1] - left[1] || left[0].localeCompare(right[0]);
		})
		.map(([color]) => color)
		.slice(0, 12);
}

function cleanFontName(value: string): string {
	return value
		.replace(/["']/g, "")
		.replace(/\+/g, " ")
		.replace(/:.+$/, "")
		.trim();
}

function extractFonts(source: string): string[] {
	const generic = new Set([
		"serif",
		"sans-serif",
		"monospace",
		"system-ui",
		"inherit",
		"initial",
		"unset",
		"arial",
		"helvetica",
		"verdana",
		"georgia",
		"times new roman",
	]);
	const counts = new Map<string, number>();
	const add = (font: string) => {
		const clean = cleanFontName(font);
		if (!clean || generic.has(clean.toLowerCase())) return;
		counts.set(clean, (counts.get(clean) || 0) + 1);
	};
	const fontPattern = /font-family\s*:\s*([^;}{]+)/gi;
	const googlePattern = /family=([^&"']+)/gi;
	let match: RegExpExecArray | null;

	while ((match = fontPattern.exec(source))) {
		const family = match[1].split(",")[0] || "";
		add(family);
	}

	while ((match = googlePattern.exec(source))) {
		add(decodeURIComponent(match[1]));
	}

	return [...counts.entries()]
		.sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
		.map(([font]) => font)
		.slice(0, 8);
}

function uniqueStrings(items: string[], limit = 10): string[] {
	const seen = new Set<string>();
	const output: string[] = [];

	for (const item of items) {
		const clean = oneLine(item, 420);
		const key = clean.toLowerCase();
		if (!clean || seen.has(key)) continue;
		seen.add(key);
		output.push(clean);
		if (output.length >= limit) break;
	}

	return output;
}

function splitSentences(text: string): string[] {
	return text
		.split(/(?<=[.!?])\s+/)
		.map((sentence) => oneLine(sentence, 260))
		.filter((sentence) => sentence.length > 35 && sentence.length < 260);
}

function sentencesWith(text: string, pattern: RegExp, limit = 8): string[] {
	return uniqueStrings(splitSentences(text).filter((sentence) => pattern.test(sentence.toLowerCase())), limit);
}

function extractCtas(pages: FetchedPage[]): string[] {
	const ctas: string[] = [];
	const pattern = /<(a|button)\b[^>]*>([\s\S]*?)<\/\1>/gi;

	for (const page of pages) {
		let match: RegExpExecArray | null;
		while ((match = pattern.exec(page.html)) && ctas.length < 40) {
			const text = oneLine(stripTags(match[2] || ""), 80);
			if (!text) continue;
			if (/\b(book|call|contact|get started|learn more|request|start|schedule|demo|consult|quote|enquire|inquire|download)\b/i.test(text)) {
				ctas.push(text);
			}
		}
	}

	return uniqueStrings(ctas, 12);
}

function buildServices(pages: FetchedPage[], links: LinkTarget[]): string {
	const headings = pages.flatMap((page) => page.summary.headings);
	const linkLabels = links.map((link) => link.label).filter(Boolean);
	const serviceHeadings = headings.filter((heading) =>
		/\b(service|services|solution|solutions|offer|offering|treatment|treatments|what we do|how we help|speciali[sz]e)\b/i.test(heading),
	);
	const serviceSentences = sentencesWith(
		pages.map((page) => page.text).join(" "),
		/\b(we help|we offer|we provide|our services|speciali[sz]e|solutions|services include|treatments include)\b/i,
		8,
	);
	const source = uniqueStrings([...serviceHeadings, ...linkLabels, ...serviceSentences], 12);
	return source.length ? source.map((item) => `- ${item}`).join("\n") : "No explicit service list was detected. Use the page evidence and headings to fill this in manually.";
}

function buildBrandVoice(text: string, ctas: string[]): string {
	const lower = text.toLowerCase();
	const traits: string[] = [];
	if (/\b(trusted|expert|professional|certified|experience|specialist)\b/.test(lower)) traits.push("expert and professional");
	if (/\b(care|support|personal|patient|friendly|family|community)\b/.test(lower)) traits.push("warm and supportive");
	if (/\b(results|proven|data|evidence|measurable|case study|performance)\b/.test(lower)) traits.push("proof-led");
	if (/\b(premium|bespoke|tailored|exclusive|luxury)\b/.test(lower)) traits.push("premium and tailored");
	if (/\b(simple|easy|fast|clear|straightforward|no jargon)\b/.test(lower)) traits.push("clear and direct");
	if (/\b(innovative|modern|technology|digital|automated|ai)\b/.test(lower)) traits.push("modern and practical");

	const selected = uniqueStrings(traits, 4);
	const ctaLine = ctas.length ? `Common calls to action: ${ctas.slice(0, 5).join(", ")}.` : "No strong repeated call to action was detected.";
	return [
		`The website voice reads as ${selected.length ? selected.join(", ") : "clear, service-led, and trust-focused"}.`,
		"It should be used as a guardrail for generated content so posts sound like the business, not a generic marketing template.",
		ctaLine,
	].join(" ");
}

function buildBrandNarrative(pages: FetchedPage[]): string {
	const home = pages[0];
	const hero = uniqueStrings([home?.summary.title, home?.summary.description, ...(home?.summary.headings || [])], 5);
	const proof = sentencesWith(
		pages.map((page) => page.text).join(" "),
		/\b(trusted|results|years|clients|customers|patients|award|certified|case study|proven|specialist)\b/i,
		5,
	);
	return [
		hero.length ? `Primary website promise: ${hero.join(" | ")}` : "Primary website promise was not obvious from the scraped pages.",
		proof.length ? `Proof and trust cues: ${proof.join(" | ")}` : "Proof and trust cues should be checked manually if the site uses images or sparse copy.",
	].join("\n");
}

function buildContentThemes(pages: FetchedPage[]): string {
	const headings = uniqueStrings(pages.flatMap((page) => page.summary.headings), 18);
	const themes = headings.filter((heading) =>
		!/\b(home|menu|navigation|footer|copyright|privacy|terms)\b/i.test(heading),
	);
	return (themes.length ? themes : headings).slice(0, 10).map((item) => `- ${item}`).join("\n");
}

function buildStyleNotes(colors: string[], fonts: string[], css: string): string {
	const layoutHints: string[] = [];
	if (/border-radius\s*:\s*(1[2-9]|[2-9]\d)px/i.test(css)) layoutHints.push("Rounded component styling appears in the CSS.");
	if (/box-shadow\s*:/i.test(css)) layoutHints.push("Card or panel depth is used through shadows.");
	if (/grid-template|display\s*:\s*grid/i.test(css)) layoutHints.push("Grid-based layout patterns are present.");
	if (/text-transform\s*:\s*uppercase/i.test(css)) layoutHints.push("Uppercase labels or eyebrow text are part of the visual language.");
	if (/linear-gradient|radial-gradient/i.test(css)) layoutHints.push("Gradient treatments appear in the design language.");

	return [
		colors.length ? `Detected color palette: ${colors.join(", ")}.` : "No reusable color palette was detected from CSS.",
		fonts.length ? `Detected typefaces: ${fonts.join(", ")}.` : "No custom font family was detected; the site may rely on system fonts or external CSS that was unavailable.",
		layoutHints.length ? `Style signals: ${layoutHints.join(" ")}` : "Style signals: layout appears to rely on standard web structure or CSS was limited.",
	].join("\n");
}

function buildImportantContext(pages: FetchedPage[], ctas: string[]): string {
	const text = pages.map((page) => page.text).join(" ");
	const proof = sentencesWith(text, /\b(results|trusted|clients|customers|patients|years|certified|guarantee|specialist|award)\b/i, 6);
	const objections = sentencesWith(text, /\b(no obligation|free|simple|easy|transparent|affordable|risk|privacy|secure|support)\b/i, 5);
	const pageLines = pages.map((page) => `- ${page.summary.title || page.url}: ${page.url}`).join("\n");
	const blogPages = pages
		.filter((page) => page.summary.page_type === "blog")
		.slice(0, 18)
		.map((page) => `- ${page.summary.title || page.url}: ${page.url} | ${oneLine(page.summary.description || page.summary.excerpt, 180)}`)
		.join("\n");

	return [
		ctas.length ? `Conversion language to reuse carefully: ${ctas.join(", ")}.` : "Conversion language: no repeated CTA was detected.",
		proof.length ? `Trust/proof cues: ${proof.join(" | ")}` : "Trust/proof cues: not enough visible proof language was detected.",
		objections.length ? `Risk reducers and objections answered: ${objections.join(" | ")}` : "Risk reducers: check manually for pricing, guarantee, privacy, or support copy.",
		blogPages ? `Existing website blog/resource library:\n${blogPages}` : "Existing website blog/resource library: no blog or resource pages were detected in this scan.",
		`Pages scanned:\n${pageLines}`,
	].join("\n\n");
}

function scanFromRow(row: WebsiteContextRow): WebsiteContextScan {
	const status = ["running", "complete", "failed"].includes(row.status)
		? (row.status as WebsiteContextScan["status"])
		: "failed";
	return {
		...row,
		status,
		pages_scanned: Number(row.pages_scanned) || 0,
		colors: parseJson<string[]>(row.colors, []),
		fonts: parseJson<string[]>(row.fonts, []),
		ctas: parseJson<string[]>(row.ctas, []),
		pages: parseJson<WebsitePageSummary[]>(row.pages, []),
	};
}

export function getWebsiteContextScan(id: string): WebsiteContextScan | null {
	const row = openWebsiteContextDb().prepare("SELECT * FROM website_context_scans WHERE id = ?").get(id) as
		| WebsiteContextRow
		| undefined;
	return row ? scanFromRow(row) : null;
}

export function getWebsiteContextScans(limit = 20): WebsiteContextScan[] {
	const rows = openWebsiteContextDb()
		.prepare("SELECT * FROM website_context_scans ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as WebsiteContextRow[];
	return rows.map(scanFromRow);
}

export function getLatestWebsiteContext(): WebsiteContextScan | null {
	const row = openWebsiteContextDb()
		.prepare("SELECT * FROM website_context_scans WHERE status = 'complete' ORDER BY datetime(completed_at) DESC, rowid DESC LIMIT 1")
		.get() as WebsiteContextRow | undefined;
	return row ? scanFromRow(row) : null;
}

function createScan(startUrl: URL): WebsiteContextScan {
	const id = randomUUID();
	openWebsiteContextDb().prepare(`
		INSERT INTO website_context_scans (id, domain, start_url, status, created_at, updated_at)
		VALUES (?, ?, ?, 'running', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(id, startUrl.hostname.replace(/^www\./i, ""), startUrl.toString());

	const scan = getWebsiteContextScan(id);
	if (!scan) throw new Error("Website context scan could not be created.");
	return scan;
}

function updateScan(id: string, values: Partial<WebsiteContextScan>): WebsiteContextScan {
	openWebsiteContextDb().prepare(`
		UPDATE website_context_scans
		SET final_url = ?,
			status = ?,
			pages_scanned = ?,
			brand_voice = ?,
			brand_narrative = ?,
			services = ?,
			colors = ?,
			fonts = ?,
			style_notes = ?,
			content_themes = ?,
			important_context = ?,
			ctas = ?,
			pages = ?,
			raw_excerpt = ?,
			error = ?,
			updated_at = CURRENT_TIMESTAMP,
			completed_at = ?
		WHERE id = ?
	`).run(
		values.final_url || "",
		values.status || "complete",
		values.pages_scanned || 0,
		cleanText(values.brand_voice, 4000),
		cleanText(values.brand_narrative, 5000),
		cleanText(values.services, 6000),
		JSON.stringify(values.colors || []),
		JSON.stringify(values.fonts || []),
		cleanText(values.style_notes, 4000),
		cleanText(values.content_themes, 6000),
		cleanText(values.important_context, 7000),
		JSON.stringify(values.ctas || []),
		JSON.stringify(values.pages || []),
		cleanText(values.raw_excerpt, 5000),
		cleanText(values.error, 1200),
		values.completed_at || nowSql(),
		id,
	);

	const scan = getWebsiteContextScan(id);
	if (!scan) throw new Error("Website context scan could not be updated.");
	return scan;
}

export function createWebsiteContextScan(input: WebsiteContextInput): WebsiteContextScan {
	const startUrl = normalizeStartUrl(input.domain);
	return createScan(startUrl);
}

async function crawlWebsite(startUrl: URL): Promise<{ pages: FetchedPage[]; priorityLinks: LinkTarget[] }> {
	const home = await fetchHtmlPage(startUrl);
	const rootUrl = new URL(home.url);
	const pages: FetchedPage[] = [home];
	const visited = new Set<string>([crawlKey(rootUrl)]);
	const queued = new Set<string>();
	const queue: LinkTarget[] = [];
	const priorityLinks: LinkTarget[] = [];

	const enqueue = (targets: LinkTarget[]) => {
		for (const target of targets) {
			try {
				const url = canonicalCrawlUrl(new URL(target.url));
				if (!isCrawlableSameSitePage(url, rootUrl)) continue;
				const key = crawlKey(url);
				if (visited.has(key) || queued.has(key)) continue;
				queued.add(key);
				queue.push({ ...target, url: url.toString() });
			} catch {
				// Ignore malformed crawl targets.
			}
		}
		queue.sort((left, right) => right.score - left.score || left.url.localeCompare(right.url));
	};

	const addPriorityLinks = (targets: LinkTarget[]) => {
		priorityLinks.push(...targets);
		const unique = uniqueTargets(priorityLinks, 80);
		priorityLinks.length = 0;
		priorityLinks.push(...unique);
	};

	const homeLinks = extractInternalLinks(home.html, rootUrl, rootUrl);
	enqueue([...(await discoverSitemapTargets(rootUrl)), ...homeLinks]);
	addPriorityLinks(extractPriorityLinks(home.html, rootUrl, rootUrl));

	while (queue.length > 0 && pages.length < WEBSITE_CRAWL_PAGE_LIMIT) {
		const batch = queue.splice(0, Math.min(CRAWL_BATCH_SIZE, WEBSITE_CRAWL_PAGE_LIMIT - pages.length));
		const fetchedPages = await Promise.all(
			batch.map(async (target) => {
				const url = new URL(target.url);
				const key = crawlKey(url);
				queued.delete(key);
				if (visited.has(key)) return null;
				visited.add(key);
				try {
					return await fetchHtmlPage(url);
				} catch {
					return null;
				}
			}),
		);

		for (const page of fetchedPages) {
			if (!page || pages.length >= WEBSITE_CRAWL_PAGE_LIMIT) continue;
			pages.push(page);
			const pageUrl = new URL(page.url);
			const links = extractInternalLinks(page.html, pageUrl, rootUrl);
			enqueue(links);
			addPriorityLinks(extractPriorityLinks(page.html, pageUrl, rootUrl));
		}
	}

	return { pages, priorityLinks };
}

export async function runWebsiteContextScanById(id: string): Promise<WebsiteContextScan> {
	const scan = getWebsiteContextScan(id);
	if (!scan) throw new Error("Website context scan was not found.");
	const startUrl = new URL(scan.start_url);

	try {
		const { pages, priorityLinks } = await crawlWebsite(startUrl);
		const combinedText = cleanText(pages.map((page) => page.text).join("\n\n"), 180_000);
		const css = await collectCss(pages);
		const ctas = extractCtas(pages);
		const colors = extractColors(`${css}\n${pages.map((page) => page.html).join("\n")}`);
		const fonts = extractFonts(`${css}\n${pages.map((page) => page.html).join("\n")}`);
		const services = buildServices(pages, priorityLinks);

		return updateScan(scan.id, {
			status: "complete",
			final_url: pages[0]?.url || startUrl.toString(),
			pages_scanned: pages.length,
			brand_voice: buildBrandVoice(combinedText, ctas),
			brand_narrative: buildBrandNarrative(pages),
			services,
			colors,
			fonts,
			style_notes: buildStyleNotes(colors, fonts, css),
			content_themes: buildContentThemes(pages),
			important_context: buildImportantContext(pages, ctas),
			ctas,
			pages: pages.map((page) => page.summary),
			raw_excerpt: combinedText,
			error: "",
			completed_at: nowSql(),
		});
	} catch (error) {
		return updateScan(scan.id, {
			status: "failed",
			error: error instanceof Error ? error.message : "Website context scan failed.",
			completed_at: nowSql(),
		});
	}
}

export async function runWebsiteContextScan(input: WebsiteContextInput): Promise<WebsiteContextScan> {
	const scan = createWebsiteContextScan(input);
	return runWebsiteContextScanById(scan.id);
}
