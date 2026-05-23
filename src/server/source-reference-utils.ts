export type SourceReferenceOrigin = "news" | "website" | "research" | "seo" | "competitor" | "unknown";

export type SourceReferenceRecord = {
	title: string;
	url: string;
	type: string;
	origin: SourceReferenceOrigin;
	origin_label: string;
	source_type: string;
	source_title: string;
	source_url: string;
	source_date: string;
	used_for: string;
};

const originLabels: Record<SourceReferenceOrigin, string> = {
	news: "News",
	website: "Website Context",
	research: "Research",
	seo: "SEO",
	competitor: "Competitor Research",
	unknown: "Source",
};

function oneLine(value: unknown, maxLength = 220): string {
	return String(value || "")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, maxLength);
}

export function publicHttpUrl(value: unknown): string {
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

export function sourceReferenceUrl(value: unknown): string {
	const match = String(value || "").match(/https?:\/\/[^\s<>"')]+/i);
	return match ? publicHttpUrl(match[0].replace(/[),.]+$/, "")) : "";
}

function hostnameForUrl(url: string): string {
	try {
		return new URL(url).hostname.replace(/^www\./i, "").toLowerCase();
	} catch {
		return "";
	}
}

function extractDate(value: string): string {
	const iso = value.match(/\b(20\d{2}|19\d{2})[-/](0?[1-9]|1[0-2])[-/](0?[1-9]|[12]\d|3[01])\b/);
	if (iso) {
		const [, year, month, day] = iso;
		return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
	}
	const named = value.match(/\b(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\s+([0-3]?\d),?\s+((?:20|19)\d{2})\b/i);
	if (!named) return "";
	const months: Record<string, string> = {
		jan: "01",
		feb: "02",
		mar: "03",
		apr: "04",
		may: "05",
		jun: "06",
		jul: "07",
		aug: "08",
		sep: "09",
		oct: "10",
		nov: "11",
		dec: "12",
	};
	return `${named[3]}-${months[named[1].slice(0, 3).toLowerCase()]}-${String(named[2]).padStart(2, "0")}`;
}

function extractUsedFor(value: string): string {
	const match = value.match(/\bUsed for\s+([^|]+)(?:\||$)/i);
	return match ? oneLine(match[1], 160) : "";
}

function inferOrigin(value: string, url: string): SourceReferenceOrigin {
	const lower = `${value} ${hostnameForUrl(url)}`.toLowerCase();
	if (/\b(news|fresh news|article|published|press|rss|feed|daily scan)\b/.test(lower)) return "news";
	if (/\b(seo|search|keyword|intent|content map|recommended page)\b/.test(lower)) return "seo";
	if (/\b(competitor|rival|benchmark)\b/.test(lower)) return "competitor";
	if (/\b(website|site page|service page|website context|page type|landing page|about page)\b/.test(lower)) return "website";
	if (/\b(research|citation|source|report|study|brief|survey|whitepaper|social post|linkedin|threads|twitter|x.com)\b/.test(lower)) return "research";
	return "unknown";
}

function inferType(value: string, url: string, origin: SourceReferenceOrigin): string {
	const lower = `${value} ${hostnameForUrl(url)}`.toLowerCase();
	if (/\b(linkedin|threads|twitter|x.com|facebook|instagram|tiktok|reddit)\b/.test(lower)) return "Social post";
	if (/\b(blog|post)\b/.test(lower) && !/\bsocial post\b/.test(lower)) return "Blog";
	if (origin === "news" || /\b(article|press)\b/.test(lower)) return "Article";
	if (origin === "seo") return "SEO target page";
	if (origin === "competitor") return "Competitor page";
	if (origin === "website") return "Website page";
	if (/\b(report|study|survey|whitepaper)\b/.test(lower)) return "Research report";
	if (origin === "research") return "Research source";
	return "Source";
}

function sourceUsageForOrigin(origin: SourceReferenceOrigin): string {
	if (origin === "news") return "news/trend angle";
	if (origin === "website") return "website context";
	if (origin === "research") return "research grounding";
	if (origin === "seo") return "SEO/search intent";
	if (origin === "competitor") return "competitor/market comparison";
	return "content grounding";
}

function completeRecord(input: {
	title: unknown;
	url: unknown;
	context?: unknown;
	type?: unknown;
	originLabel?: unknown;
	sourceDate?: unknown;
	usedFor?: unknown;
}): SourceReferenceRecord | null {
	const href = publicHttpUrl(input.url);
	if (!href) return null;
	const contextText = oneLine(input.context, 260);
	const title = oneLine(input.title, 180) || hostnameForUrl(href) || href;
	const origin = inferOrigin(`${title} ${contextText} ${input.originLabel || ""}`, href);
	const type = oneLine(input.type, 80) || inferType(`${title} ${contextText}`, href, origin);
	const sourceDate = oneLine(input.sourceDate, 40) || extractDate(contextText);
	const originLabel = oneLine(input.originLabel, 80) || originLabels[origin];
	const usedFor = oneLine(input.usedFor, 160) || extractUsedFor(contextText) || sourceUsageForOrigin(origin);
	return {
		title,
		url: href,
		type,
		origin,
		origin_label: originLabel,
		source_type: type,
		source_title: title,
		source_url: href,
		source_date: sourceDate,
		used_for: usedFor,
	};
}

function recordFromParts(title: unknown, url: unknown, context: unknown = ""): SourceReferenceRecord | null {
	const href = publicHttpUrl(url);
	if (!href) return null;
	const contextText = oneLine(context, 260);
	const origin = inferOrigin(`${title} ${contextText}`, href);
	const type = inferType(`${title} ${contextText}`, href, origin);
	return completeRecord({ title, url: href, context: contextText, type, originLabel: originLabels[origin] });
}

export function parseSourceReferenceLine(value: unknown): SourceReferenceRecord | null {
	const line = oneLine(value, 1000);
	const url = sourceReferenceUrl(line);
	if (!url) return null;
	const beforeUrl = line
		.replace(url, "")
		.replace(/[-:|\s]+$/g, "")
		.trim();
	const parts = beforeUrl
		.split("|")
		.map((part) => oneLine(part, 120))
		.filter(Boolean);
	const title = parts[0] || hostnameForUrl(url) || url;
	const context = parts.slice(1).join(" | ");
	return recordFromParts(title, url, context || beforeUrl);
}

function parseSourceObject(value: Record<string, unknown>): SourceReferenceRecord | null {
	const url = value.source_url || value.url || value.href || value.link;
	const title = value.source_title || value.title || value.label || value.name || value.source || url;
	const context = [
		value.used_for,
		value.type,
		value.source_type,
		value.origin,
		value.origin_label,
		value.context,
	]
		.map((item) => oneLine(item, 120))
		.filter(Boolean)
		.join(" | ");
	const record = completeRecord({
		title,
		url,
		context,
		type: value.source_type || value.type,
		originLabel: value.origin_label,
		sourceDate: value.source_date || value.published_at || value.date,
		usedFor: value.used_for,
	});
	if (!record) return null;
	return record;
}

export function parseSourceReferences(value: unknown): SourceReferenceRecord[] {
	const rawItems: unknown[] = [];
	if (Array.isArray(value)) {
		rawItems.push(...value);
	} else if (typeof value === "string") {
		const trimmed = value.trim();
		if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
			try {
				const parsed = JSON.parse(trimmed);
				rawItems.push(...(Array.isArray(parsed) ? parsed : [parsed]));
			} catch {
				rawItems.push(...trimmed.split(/\n+/));
			}
		} else {
			rawItems.push(...trimmed.split(/\n+/));
		}
	} else if (value && typeof value === "object") {
		rawItems.push(value);
	}

	const seen = new Set<string>();
	const output: SourceReferenceRecord[] = [];
	for (const item of rawItems) {
		const record = item && typeof item === "object" && !Array.isArray(item)
			? parseSourceObject(item as Record<string, unknown>)
			: parseSourceReferenceLine(item);
		if (!record || seen.has(record.url.toLowerCase())) continue;
		seen.add(record.url.toLowerCase());
		output.push(record);
	}
	return output;
}

export function sourceReferenceText(records: SourceReferenceRecord[]): string {
	return records
		.map((record) => {
			const provenance = [
				record.type,
				record.origin_label,
				record.source_date ? `Date ${record.source_date}` : "",
				record.used_for ? `Used for ${record.used_for}` : "",
			].filter(Boolean).join(" | ");
			return `${record.title} | ${provenance} - ${record.url}`;
		})
		.join("\n");
}

export function sourceReferenceDataJson(records: SourceReferenceRecord[]): string {
	return JSON.stringify(records);
}

export function sourceReferenceOriginLabel(origin: SourceReferenceOrigin | string): string {
	return originLabels[origin as SourceReferenceOrigin] || "Source";
}
