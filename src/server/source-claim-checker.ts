export type SourceClaimCheckInput = {
	title?: unknown;
	body?: unknown;
	channel?: unknown;
	content_role?: unknown;
	source_labels?: unknown;
	source_references?: unknown;
};

export type SourceClaimCheckResult = {
	passed: boolean;
	status: "passed" | "needs_source";
	requires_public_source: boolean;
	has_public_source: boolean;
	public_urls: string[];
	triggers: string[];
	warnings: string[];
	score_penalty: number;
	readiness_cap: number;
	recommended_status: "review" | "draft";
};

function cleanText(value: unknown, limit = 60000): string {
	return String(value || "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/\s+\n/g, "\n")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, limit);
}

function oneLine(value: unknown, limit = 220): string {
	return cleanText(value, limit).replace(/\s+/g, " ").trim();
}

function htmlToText(value: unknown): string {
	return cleanText(value)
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

function publicHttpUrl(value: unknown): string {
	const raw = String(value || "").trim();
	if (!raw || /^bdlp:\/\//i.test(raw)) return "";

	try {
		const url = new URL(raw);
		if (url.protocol !== "http:" && url.protocol !== "https:") return "";
		url.hash = "";
		return url.toString();
	} catch {
		return "";
	}
}

function extractPublicUrls(value: unknown): string[] {
	const seen = new Set<string>();
	const output: string[] = [];
	const matches = cleanText(value).match(/https?:\/\/[^\s<>"')]+/gi) || [];

	for (const match of matches) {
		const url = publicHttpUrl(match.replace(/[),.]+$/, ""));
		if (!url || seen.has(url.toLowerCase())) continue;
		seen.add(url.toLowerCase());
		output.push(url);
	}

	return output;
}

function normalizeList(value: unknown): string[] {
	const raw = Array.isArray(value) ? value : String(value || "").split(/\n|,/);
	return raw.map((item) => oneLine(item, 360)).filter(Boolean);
}

function splitSentences(value: string): string[] {
	return value
		.split(/(?<=[.!?])\s+(?=(?:["'])?[A-Z0-9])/g)
		.map((item) => oneLine(item, 360))
		.filter(Boolean);
}

function triggerSentences(text: string, pattern: RegExp, label: string, limit = 2): string[] {
	return splitSentences(text)
		.filter((sentence) => pattern.test(sentence))
		.slice(0, limit)
		.map((sentence) => `${label}: ${sentence}`);
}

export function checkSourceClaims(input: SourceClaimCheckInput): SourceClaimCheckResult {
	const title = oneLine(input.title, 240);
	const bodyText = htmlToText(input.body);
	const sourceLabels = normalizeList(input.source_labels);
	const sourceReferences = normalizeList(input.source_references);
	const haystack = [title, bodyText].filter(Boolean).join(" ");
	const lower = haystack.toLowerCase();
	const labelText = sourceLabels.join(" ").toLowerCase();
	const contentRole = String(input.content_role || "").toLowerCase();
	const publicUrls = Array.from(
		new Set([
			...extractPublicUrls(input.source_references),
			...extractPublicUrls(input.body),
		]),
	);
	const hasLocalOnlyReference = sourceReferences.some((reference) => /^bdlp:\/\//i.test(reference));
	const triggers: string[] = [];

	if (contentRole === "news" || labelText.includes("fresh news")) {
		triggers.push("news-led content");
	}
	if (/\b(according to|reported|published|announced|article|news|blog post|social post|linkedin post|thread|rss|feed)\b/i.test(haystack)) {
		triggers.push("external article or post reference");
	}
	if (/\b(latest|recent|this week|current|new trend|trend|trending|market signal|industry signal|industry shift|buyer behaviour|buyer behavior)\b/i.test(haystack)) {
		triggers.push("timely trend or market signal");
	}
	if (/\b(competitor|competitors|rival|benchmark|market gap|comparison data|category language)\b/i.test(haystack)) {
		triggers.push("competitor or market comparison");
	}
	if (/\b(study|survey|report|research shows|data shows|statistics|figures|according to research|source says)\b/i.test(haystack)) {
		triggers.push("research/statistical claim");
	}
	if (/\b\d+(?:\.\d+)?\s?(?:%|percent|x|times|k|m|million|billion|rand|usd|\$|rands?)\b/i.test(haystack)) {
		triggers.push("numeric or quantified claim");
	}
	if (/\b(best|number one|#1|guarantee|guaranteed|proven results|case stud(?:y|ies)|award-winning|certified|fastest|leading provider|market leader)\b/i.test(haystack)) {
		triggers.push("high-proof marketing claim");
	}
	if (labelText.includes("website context") || labelText.includes("seo content map")) {
		if (/\b(on the website|website signal|resource page|service page|blog page|seo map|search intent|keyword)\b/i.test(lower)) {
			triggers.push("website or SEO source reference");
		}
	}
	if (labelText.includes("research brief") && /\b(research|brief|finding|signal|source|evidence)\b/i.test(lower)) {
		triggers.push("research brief source reference");
	}

	const cleanTriggers = [...new Set(triggers)];
	const requiresPublicSource = cleanTriggers.length > 0;
	const hasPublicSource = publicUrls.length > 0;
	const warnings: string[] = [];

	if (requiresPublicSource && !hasPublicSource) {
		warnings.push(
			"Source/claim check: this draft uses news, trend, research, competitor, statistic, or outside-source language but has no public source URL. Add a link or soften the claim before approval.",
		);
		if (hasLocalOnlyReference) {
			warnings.push("Source/claim check: local fallback news signals are internal only and cannot be used as public citations.");
		}
		const samples = [
			...triggerSentences(haystack, /\b(according to|reported|published|announced|article|news|study|survey|report|research shows|data shows|competitor|trend|latest|recent)\b/i, "Check"),
			...triggerSentences(haystack, /\b\d+(?:\.\d+)?\s?(?:%|percent|x|times|million|billion|rand|usd|\$)\b/i, "Quantified claim", 1),
		].slice(0, 3);
		warnings.push(...samples);
	}

	return {
		passed: !requiresPublicSource || hasPublicSource,
		status: requiresPublicSource && !hasPublicSource ? "needs_source" : "passed",
		requires_public_source: requiresPublicSource,
		has_public_source: hasPublicSource,
		public_urls: publicUrls,
		triggers: cleanTriggers,
		warnings,
		score_penalty: requiresPublicSource && !hasPublicSource ? 30 : 0,
		readiness_cap: requiresPublicSource && !hasPublicSource ? 55 : 100,
		recommended_status: requiresPublicSource && !hasPublicSource ? "draft" : "review",
	};
}

export function sourceClaimCheckSummary(result: SourceClaimCheckResult): string {
	if (result.passed) {
		if (!result.requires_public_source) return "Source/claim check passed: no public citation required.";
		return `Source/claim check passed: ${result.public_urls.length} public source URL(s) found.`;
	}
	return `Source/claim check needs source: ${result.triggers.join(", ") || "source-dependent claim"} requires a public URL.`;
}
