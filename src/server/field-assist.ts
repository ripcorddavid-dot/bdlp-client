import { buildKimiWorkspaceContext, buildKimiWorkspaceSnapshot, generateKimiText, getKimiSettings } from "./kimi-db";

type FormContextItem = {
	label: string;
	value: string;
};

export type FieldAssistInput = {
	label?: unknown;
	name?: unknown;
	type?: unknown;
	placeholder?: unknown;
	description?: unknown;
	current_value?: unknown;
	page_title?: unknown;
	page_intro?: unknown;
	page_path?: unknown;
	section_title?: unknown;
	section_text?: unknown;
	form_context?: unknown;
};

export type FieldAssistResult = {
	suggestion: string;
	model: string;
	method: string;
};

function clean(value: unknown, maxLength = 1200): string {
	return String(value || "")
		.replace(/\s+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim()
		.slice(0, maxLength);
}

function oneLine(value: unknown, maxLength = 220): string {
	return clean(value, maxLength).replace(/\s+/g, " ");
}

function publicHttpUrl(value: unknown): string {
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

function normalizeFormContext(value: unknown): FormContextItem[] {
	if (!Array.isArray(value)) return [];

	return value
		.map((item) => {
			if (!item || typeof item !== "object") return null;
			const record = item as Record<string, unknown>;
			const label = oneLine(record.label, 80);
			const fieldValue = oneLine(record.value, 220);
			if (!label || !fieldValue) return null;
			return { label, value: fieldValue };
		})
		.filter((item): item is FormContextItem => Boolean(item))
		.slice(0, 16);
}

function isLongField(input: FieldAssistInput): boolean {
	const haystack = [
		input.type,
		input.label,
		input.name,
		input.placeholder,
		input.description,
		input.section_title,
	].join(" ").toLowerCase();

	return /\b(textarea|body|content|notes|description|summary|context|profile|persona|html|code|newsletter|post|brief|direction|voice|narrative|bio|objections|goals|pains|rules|questions)\b/.test(haystack);
}

function isSocialOrMarketingField(input: FieldAssistInput): boolean {
	const haystack = [
		input.label,
		input.name,
		input.placeholder,
		input.description,
		input.page_title,
		input.page_intro,
		input.section_title,
		input.section_text,
	].join(" ").toLowerCase();

	return /\b(social|linkedin|threads|twitter|x post|post text|caption|calendar|campaign|marketing|content body)\b/.test(haystack);
}

function outputLimit(input: FieldAssistInput): number {
	const haystack = [input.label, input.name, input.type].join(" ").toLowerCase();
	if (/\b(html|code|newsletter)\b/.test(haystack)) return 5000;
	if (isLongField(input)) return 1800;
	return 180;
}

function stripFences(value: string): string {
	return value
		.replace(/^```(?:html|text|markdown|md)?\s*/i, "")
		.replace(/\s*```$/i, "")
		.trim();
}

function splitSentences(value: string): string[] {
	return value
		.split(/(?<=[.!?])\s+(?=(?:["'\u201c])?[A-Z0-9])/g)
		.map((item) => item.trim())
		.filter(Boolean);
}

function formatSocialSuggestion(value: string): string {
	const withoutFences = stripFences(value)
		.replace(/^did you know that\s+/i, "Most buyers notice this before they call: ")
		.replace(/^did you know\??\s*/i, "Most buyers notice this before they call: ")
		.replace(/\s+#\w[\w-]*/g, "")
		.trim();
	const lines = withoutFences
		.replace(/\r\n?/g, "\n")
		.split("\n")
		.map((line) => line.trim())
		.filter((line, index, lines) => line || lines[index - 1]);
	const output: string[] = [];

	for (const line of lines) {
		if (!line) {
			output.push("");
			continue;
		}

		if (/^([-*\u2022]|\d+[.)])\s+/.test(line) || /^https?:\/\//i.test(line)) {
			output.push(line);
			continue;
		}

		const sentences = splitSentences(line);
		if (sentences.length <= 1) {
			output.push(line);
			continue;
		}

		for (const sentence of sentences) {
			output.push(sentence);
			output.push("");
		}
	}

	return output
		.join("\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

function formatSuggestion(input: FieldAssistInput, value: string): string {
	const cleaned = stripFences(clean(value, outputLimit(input)));
	return isSocialOrMarketingField(input) ? formatSocialSuggestion(cleaned).slice(0, outputLimit(input)) : cleaned;
}

function fallbackSuggestion(input: FieldAssistInput): string {
	const snapshot = buildKimiWorkspaceSnapshot();
	const profile = snapshot.profile;
	const website = snapshot.website_context;
	const label = oneLine(input.label || input.name || "This field", 120);
	const lower = label.toLowerCase();
	const offer = oneLine(profile.offer_summary || website?.services || "the core offer", 180);
	const audience = oneLine(profile.target_segments || profile.ideal_customer_profile || "the best-fit audience", 180);
	const brandVoice = oneLine(profile.brand_voice || website?.brand_voice || "clear, useful, confident, and lightly witty", 180);
	const news = snapshot.fresh_news[0];

	if (lower.includes("business name")) return profile.business_name || "";
	if (lower.includes("industry")) return profile.industry || "";
	if (lower.includes("region")) return profile.target_region || "";
	if (lower.includes("brand voice")) return brandVoice;
	if (lower.includes("campaign")) return `Trust-building campaign for ${audience}`;
	if (lower.includes("title")) return `${profile.business_name || "Campaign"}: a useful next step for ${audience}`;
	if (lower.includes("alt")) return `Brand asset for ${profile.business_name || "the business"}`;
	if (lower.includes("news") && news) {
		const url = publicHttpUrl(news.url);
		return `${news.title}: ${oneLine(news.angle || news.summary, 140)}${url ? ` Source: ${url}` : ""}`;
	}

	if (!isLongField(input)) {
		return `${profile.business_name || "BDLP"} ${label}`.slice(0, outputLimit(input));
	}

	return [
		`${label}:`,
		`Write for ${audience}. Keep the voice ${brandVoice}.`,
		`Anchor the point in ${offer}.`,
		news ? `Fresh angle to consider: ${news.title} (${news.source})${publicHttpUrl(news.url) ? ` - ${news.url}` : ""}.` : "Use a practical, audience-first angle rather than a generic sales pitch.",
	].join("\n");
}

function buildPrompt(input: FieldAssistInput): string {
	const formContext = normalizeFormContext(input.form_context);
	const current = clean(input.current_value, 4000);
	const fieldLabel = oneLine(input.label || input.name || "Unlabelled field", 160);
	const fieldType = oneLine(input.type || "text", 60);
	const maxLength = outputLimit(input);
	const pageContext = [
		`Page title: ${oneLine(input.page_title, 160) || "Unknown page"}`,
		`Page intro: ${oneLine(input.page_intro, 260) || "None supplied"}`,
		`Page path: ${oneLine(input.page_path, 180) || "Unknown path"}`,
		`Section: ${oneLine(input.section_title, 160) || "Unknown section"}`,
		`Nearby page copy: ${clean(input.section_text, 800) || "None supplied"}`,
	].join("\n");

	return [
		"You are the field-level AI writing assistant inside the BDLP Astro app.",
		"Your job is to produce the best possible value for one specific form field, using the saved business context and the current page context.",
		"Return only the field value. No preamble. No quotes around the answer. No markdown fences. Do not say what you are doing.",
		"Be intelligent, useful, and commercially sharp. If the field is marketing or social content, use a strong hook, crisp formatting, organic-social rhythm, and smart understated humor where appropriate.",
		"For social or marketing post fields: make the content worth reading as a small human moment, tension, mistake, trade-off, or useful example. Do not sound like a brochure.",
		"For social or marketing post fields: avoid bland hooks like Did you know, Breaking news, Are you ready, Unlock, Transform, Elevate, or Let's grow together.",
		"For social or marketing post fields: also avoid AI-tell filler like leverage, seamless, invaluable, cultivate, game changer, secret weapon, here's the thing, and polished corporate claims.",
		"For social or marketing post fields: vary sentence length, keep the best line, and cut anything that explains the obvious.",
		"For social or marketing post fields: put each sentence or complete idea on its own line, use blank lines between thought blocks, and use '-' bullets for lists.",
		"For social or marketing post fields: teach one useful idea before any offer. End with a specific, low-pressure CTA rather than a generic contact-us line.",
		"If the field references news, a website page, article, blog, social post, or research source and a public URL is available in context, include the link. If there is no URL, label it as saved/internal context instead of making it look external.",
		"Do not invent fake proof, case studies, statistics, client names, guarantees, dates, or credentials. If the field needs proof and none is available, phrase it as a direction or placeholder the user can verify.",
		"Prefer concise output for single-line inputs. For textareas, use readable line breaks or bullets only when they help the user paste it directly.",
		`Maximum output length: ${maxLength} characters.`,
		"",
		"TARGET FIELD",
		`Label: ${fieldLabel}`,
		`Name: ${oneLine(input.name, 120) || "Unknown"}`,
		`Type: ${fieldType}`,
		`Placeholder: ${oneLine(input.placeholder, 220) || "None"}`,
		`Field help text: ${oneLine(input.description, 320) || "None"}`,
		current ? `Current value to improve or complete:\n${current}` : "Current value: blank. Generate a useful first draft.",
		"",
		"PAGE CONTEXT",
		pageContext,
		formContext.length ? `Other filled fields in this form:\n${formContext.map((item) => `- ${item.label}: ${item.value}`).join("\n")}` : "Other filled fields in this form: none supplied.",
		"",
		buildKimiWorkspaceContext(),
	].join("\n");
}

export async function generateFieldAssistSuggestion(input: FieldAssistInput): Promise<FieldAssistResult> {
	const settings = getKimiSettings();
	const prompt = buildPrompt(input);

	try {
		const kimi = await generateKimiText(prompt, false);
		if (kimi?.text) {
			return {
				suggestion: formatSuggestion(input, kimi.text),
				model: kimi.model,
				method: `Kimi field assist using ${kimi.model}.`,
			};
		}
	} catch {
		// Keep the UI useful if the live model is temporarily unreachable.
	}

	return {
		suggestion: formatSuggestion(input, fallbackSuggestion(input)),
		model: settings.fast_model,
		method: settings.configured ? "Local fallback after Kimi field assist was unavailable." : "Local fallback; Kimi key is not configured.",
	};
}
