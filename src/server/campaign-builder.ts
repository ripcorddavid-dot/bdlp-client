import { randomUUID } from "node:crypto";
import { textToPoints } from "../data/bdlp";
import { getBusinessProfile } from "./business-profile-db";
import { saveBlogDraft, type BlogDraft } from "./blog-db";
import { saveSocialContentItem, type SocialContentChannel, type SocialContentItem } from "./content-item-db";
import { getFreshNewsItems, type NewsItem } from "./news-db";
import { saveNewsletterDraft, type NewsletterDraft } from "./newsletter-db";
import { getPersonas, type Persona } from "./persona-db";
import { getLatestResearchJob } from "./research-db";
import { scoreContentQuality } from "./human-voice-score";
import { parseSourceReferences, sourceReferenceDataJson, sourceReferenceText } from "./source-reference-utils";

export type CampaignChannel = "blog" | "newsletter" | SocialContentChannel;

export type CampaignBuilderInput = {
	goal?: unknown;
	offer?: unknown;
	persona_id?: unknown;
	topic?: unknown;
	channels?: unknown;
	start_date?: unknown;
	end_date?: unknown;
	cta?: unknown;
	status?: unknown;
};

export type CampaignPackageItem = {
	id: string;
	channel: CampaignChannel;
	content_type: "blog_post" | "newsletter" | "social_post";
	title: string;
	status: string;
	scheduled_at: string;
	image_prompt: string;
	source_references: string;
};

export type CampaignPackageResult = {
	ok: true;
	campaign_id: string;
	campaign: string;
	summary: string;
	input: {
		goal: string;
		offer: string;
		persona_id: string;
		persona_label: string;
		topic: string;
		channels: CampaignChannel[];
		start_date: string;
		end_date: string;
		cta: string;
	};
	items: CampaignPackageItem[];
	saved: {
		blog_draft_ids: string[];
		newsletter_draft_ids: string[];
		social_content_item_ids: string[];
	};
};

const campaignChannels: CampaignChannel[] = ["blog", "newsletter", "linkedin", "x", "threads"];
const socialChannels: SocialContentChannel[] = ["linkedin", "x", "threads"];
const channelLabels: Record<CampaignChannel, string> = {
	blog: "Blog",
	newsletter: "Newsletter",
	linkedin: "LinkedIn",
	x: "X",
	threads: "Threads",
};

function cleanText(value: unknown, maxLength = 1000): string {
	return String(value ?? "")
		.replace(/\r\n/g, "\n")
		.replace(/\r/g, "\n")
		.replace(/\n{4,}/g, "\n\n\n")
		.trim()
		.slice(0, maxLength);
}

function oneLine(value: unknown, maxLength = 220): string {
	return cleanText(value, maxLength).replace(/\s+/g, " ").trim();
}

function escapeHtml(value: unknown): string {
	return String(value ?? "")
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function normalizeChannel(value: unknown): CampaignChannel | null {
	const raw = String(value || "")
		.trim()
		.toLowerCase()
		.replace(/\s+/g, "-");
	const channel = raw === "twitter" || raw === "x-twitter" ? "x" : raw;
	return campaignChannels.includes(channel as CampaignChannel) ? (channel as CampaignChannel) : null;
}

function normalizeChannels(value: unknown): CampaignChannel[] {
	const rawItems = Array.isArray(value)
		? value
		: String(value || "")
				.split(/[,\n]/)
				.map((item) => item.trim())
				.filter(Boolean);
	const channels = rawItems
		.map(normalizeChannel)
		.filter((channel): channel is CampaignChannel => Boolean(channel));
	const unique = [...new Set(channels)];
	return unique.length ? campaignChannels.filter((channel) => unique.includes(channel)) : [...campaignChannels];
}

function normalizeStatus(value: unknown): "draft" | "review" {
	return String(value || "").trim() === "draft" ? "draft" : "review";
}

function todayDate(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function addDays(value: Date, days: number): Date {
	const date = new Date(value);
	date.setDate(date.getDate() + days);
	return date;
}

function parseDate(value: unknown, fallback: Date): Date {
	const raw = String(value || "").trim();
	if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
		const parsed = new Date(`${raw}T00:00:00`);
		if (!Number.isNaN(parsed.getTime())) return parsed;
	}
	return fallback;
}

function dateValue(date: Date): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function dateTimeValue(date: Date, hour: number, minute = 0): string {
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${dateValue(date)} ${pad(hour)}:${pad(minute)}:00`;
}

function scheduleForChannels(channels: CampaignChannel[], start: Date, end: Date): Record<CampaignChannel, string> {
	const totalDays = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86400000));
	const hours: Record<CampaignChannel, number> = {
		blog: 9,
		newsletter: 10,
		linkedin: 11,
		x: 14,
		threads: 15,
	};
	const output = {} as Record<CampaignChannel, string>;

	channels.forEach((channel, index) => {
		const dayOffset = channels.length <= 1 ? 0 : Math.round((totalDays * index) / Math.max(1, channels.length - 1));
		output[channel] = dateTimeValue(addDays(start, dayOffset), hours[channel], channel === "x" ? 30 : 0);
	});

	return output;
}

function shortText(value: string, maxWords: number): string {
	const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function firstPoint(value: string, fallback: string): string {
	return textToPoints(value)[0] || fallback;
}

function selectedPersona(personaId: string): Persona | null {
	const personas = getPersonas();
	return personas.find((persona) => persona.id === personaId) || personas[0] || null;
}

function campaignSlug(value: string): string {
	return value
		.toLowerCase()
		.replace(/&/g, " and ")
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 120);
}

function sourceReferencesForCampaign(topic: string, news: NewsItem[]): { text: string; data: string; visibleHtml: string } {
	const publicNews = news.filter((item) => /^https?:\/\//i.test(item.url)).slice(0, 4);
	const records = parseSourceReferences(
		publicNews.map((item) => ({
			source_title: item.title,
			source_url: item.url,
			source_type: "Article",
			source_date: item.published_at.slice(0, 10),
			used_for: `${topic} campaign grounding`,
		})),
	);
	const publicText = sourceReferenceText(records);
	const internalLines = [
		"Saved Business Context | Internal workspace source | Used for offer, positioning, and voice",
		"Persona Builder | Internal workspace source | Used for audience pains, goals, and decision factors",
		"Business Info Scraper | Internal workspace source | Used for proof, objections, and research themes",
	];
	const text = [publicText, ...internalLines].filter(Boolean).join("\n");
	const visibleHtml = records.length
		? `<ul>${records.map((record) => `<li><a href="${escapeHtml(record.url)}">${escapeHtml(record.title)}</a></li>`).join("")}</ul>`
		: "<p>Internal workspace sources: Business Context, Persona Builder, and latest research brief.</p>";
	return {
		text,
		data: sourceReferenceDataJson(records),
		visibleHtml,
	};
}

function imagePrompt(input: {
	business: string;
	topic: string;
	goal: string;
	offer: string;
	personaLabel: string;
	channel: CampaignChannel;
}): string {
	const aspect = input.channel === "blog" || input.channel === "newsletter" ? "wide editorial cover" : "square social post";
	return [
		`${aspect} for ${input.business}.`,
		`Campaign topic: ${input.topic}.`,
		`Goal: ${input.goal}.`,
		`Offer: ${input.offer}.`,
		`Audience: ${input.personaLabel}.`,
		"Show a realistic business moment, clear human attention, practical digital work, natural light, restrained brand feel, no readable text, no logos, no fake interface screens, no clutter.",
	].join(" ");
}

function buildBlogHtml(input: {
	title: string;
	business: string;
	goal: string;
	offer: string;
	topic: string;
	cta: string;
	audience: string;
	pain: string;
	proof: string;
	difference: string;
	sourceHtml: string;
}): string {
	return `<!doctype html><html><body><article>
<h1>${escapeHtml(input.title)}</h1>
<p>${escapeHtml(input.audience)} do not need another broad marketing claim. They need to know what is getting in the way, what to fix first, and why the next step is worth their time.</p>
<h2>The problem this campaign is built around</h2>
<p>${escapeHtml(input.pain)} That friction matters because it slows the buyer down before a useful conversation can happen.</p>
<h2>What should change first</h2>
<p>The campaign goal is simple: ${escapeHtml(input.goal)}. The first useful move is to connect the offer to one visible business problem, then make the action small enough that a busy buyer can say yes.</p>
<h2>Where ${escapeHtml(input.business)} fits</h2>
<p>${escapeHtml(input.offer)} The practical angle is not to sound louder. It is to make the buyer's next decision clearer.</p>
<h2>Proof to keep close</h2>
<p>${escapeHtml(input.proof)} Use this proof carefully. The content should show the reason behind the recommendation before it asks for attention.</p>
<h2>The campaign message</h2>
<p>${escapeHtml(input.difference)} For ${escapeHtml(input.topic)}, the strongest message is: fix the operational drag first, then use content to help the right buyer recognize themselves.</p>
<h2>Next step</h2>
<p>${escapeHtml(input.cta)}</p>
<section class="sources"><h2>Sources</h2>${input.sourceHtml}</section>
</article></body></html>`;
}

function buildNewsletterHtml(input: {
	title: string;
	business: string;
	topic: string;
	goal: string;
	offer: string;
	cta: string;
	audience: string;
	pain: string;
	sourceHtml: string;
}): string {
	return `<!doctype html><html><body><div class="newsletter">
<section class="newsletter-hero"><p>${escapeHtml(input.topic)}</p><h1>${escapeHtml(input.title)}</h1><p>${escapeHtml(input.goal)}</p></section>
<section><h2>The useful idea</h2><p>${escapeHtml(input.audience)} are usually not short on options. They are short on clear proof, clean next steps, and confidence that the offer fits their real problem.</p></section>
<section><h2>What to watch</h2><p>${escapeHtml(input.pain)} If this shows up in the buyer journey, the campaign should make that friction easier to see and easier to act on.</p></section>
<section><h2>How ${escapeHtml(input.business)} can help</h2><p>${escapeHtml(input.offer)}</p></section>
<section><h2>One next action</h2><p>${escapeHtml(input.cta)}</p></section>
<section><h2>Sources and review notes</h2>${input.sourceHtml}</section>
</div></body></html>`;
}

function socialBody(input: {
	channel: SocialContentChannel;
	business: string;
	goal: string;
	offer: string;
	topic: string;
	cta: string;
	audience: string;
	pain: string;
}): string {
	if (input.channel === "x") {
		return [
			`${input.topic}: a useful campaign starts with the buyer's real friction.`,
			`${input.pain}`,
			`The point is not more noise. It is a clearer next step: ${input.cta}`,
		].join("\n\n");
	}

	if (input.channel === "threads") {
		return [
			`A small campaign thought for ${input.audience}:`,
			`If the buyer cannot see the problem, the offer has to work too hard.`,
			`${input.topic} should make one thing easier to understand: ${input.goal}.`,
			`Then the CTA can stay plain: ${input.cta}`,
		].join("\n\n");
	}

	return [
		`A good ${input.topic} campaign does not start with channels. It starts with the moment a buyer realizes the current way of working is costing them attention, time, or trust.`,
		`${input.pain}`,
		`${input.business} can connect that problem to ${input.offer}. The content job is to make the path feel specific: what is happening, why it matters, and what to check next.`,
		`Next step: ${input.cta}`,
	].join("\n\n");
}

function summaryForItems(items: CampaignPackageItem[]): string {
	const parts = items.map((item) => `${channelLabels[item.channel]} ${item.status}`).join(", ");
	return `Saved ${items.length} campaign item${items.length === 1 ? "" : "s"}: ${parts}.`;
}

export function generateCampaignPackage(input: CampaignBuilderInput): CampaignPackageResult {
	const profile = getBusinessProfile();
	const latestResearch = getLatestResearchJob();
	const campaignId = randomUUID();
	const business = oneLine(profile.business_name, 120) || "BDLP";
	const goal = oneLine(input.goal, 260) || firstPoint(profile.business_goals, "Generate better-fit marketing conversations");
	const offer = oneLine(input.offer, 420) || firstPoint(profile.offer_summary, "A practical offer that solves a visible buyer problem");
	const topic = oneLine(input.topic, 180) || "AI marketing automation";
	const cta = oneLine(input.cta, 240) || "Book a short review";
	const channels = normalizeChannels(input.channels);
	const status = normalizeStatus(input.status);
	const startFallback = parseDate(todayDate(), new Date());
	const start = parseDate(input.start_date, addDays(startFallback, 1));
	let end = parseDate(input.end_date, addDays(start, 14));
	if (end.getTime() < start.getTime()) end = addDays(start, 14);
	const persona = selectedPersona(oneLine(input.persona_id, 80));
	const personaLabel = persona ? `${persona.name}${persona.role ? `, ${persona.role}` : ""}` : firstPoint(profile.target_segments, "best-fit buyer");
	const audience = persona?.role || firstPoint(profile.target_segments, "best-fit buyers");
	const pain = firstPoint(persona?.pain_points || profile.buying_triggers, "The buyer can see the friction, but the next decision still feels unclear.");
	const proof = firstPoint(profile.proof_assets || profile.case_studies, `${business} has saved proof and case context in the workspace.`);
	const difference = firstPoint(profile.differentiation, `${business} explains the operational problem behind the marketing surface.`);
	const campaign = `${topic} - ${goal}`.slice(0, 180);
	const news = getFreshNewsItems(8);
	const sources = sourceReferencesForCampaign(topic, news);
	const schedules = scheduleForChannels(channels, start, end);
	const saved = {
		blog_draft_ids: [] as string[],
		newsletter_draft_ids: [] as string[],
		social_content_item_ids: [] as string[],
	};
	const items: CampaignPackageItem[] = [];
	const sourceResearchId = latestResearch?.id || "";
	const common = {
		business,
		goal,
		offer,
		topic,
		cta,
		audience,
		pain,
		proof,
		difference,
		sourceHtml: sources.visibleHtml,
	};

	if (channels.includes("blog")) {
		const title = `${topic}: what ${shortText(audience, 8)} should fix first`;
		const body = buildBlogHtml({ ...common, title });
		const quality = scoreContentQuality({ title, body, channel: "blog" });
		const prompt = imagePrompt({ business, topic, goal, offer, personaLabel, channel: "blog" });
		const blog: BlogDraft = saveBlogDraft({
			title,
			body,
			status,
			scheduled_at: schedules.blog,
			persona_id: persona?.id || "",
			campaign,
			ai_model: "astro:campaign-builder",
			source_research_job_id: sourceResearchId,
			image_prompt: prompt,
			seo_title: title,
			meta_description: `A practical ${business} campaign article about ${topic}, ${goal}, and the next action buyers can take.`,
			slug: campaignSlug(title),
			natural_keywords: [topic, business, shortText(goal, 6)].filter(Boolean).join(", "),
			excerpt: `${topic} campaign angle for ${audience}: ${goal}.`,
			source_references: sources.text,
			source_reference_data: sources.data,
			human_voice_score: quality.human_voice.score,
			human_voice_warnings: quality.human_voice.warnings.join("\n"),
			publish_readiness_score: quality.score,
			approval_warnings: [...quality.blockers, ...quality.warnings].join("\n"),
			image_generation_status: "none",
		});
		saved.blog_draft_ids.push(blog.id);
		items.push({
			id: blog.id,
			channel: "blog",
			content_type: "blog_post",
			title: blog.title,
			status: blog.status,
			scheduled_at: blog.scheduled_at,
			image_prompt: blog.image_prompt,
			source_references: blog.source_references,
		});
	}

	if (channels.includes("newsletter")) {
		const title = `${topic}: one useful next step`;
		const body = buildNewsletterHtml({ ...common, title });
		const prompt = imagePrompt({ business, topic, goal, offer, personaLabel, channel: "newsletter" });
		const draft: NewsletterDraft = saveNewsletterDraft({
			title,
			body,
			status,
			scheduled_at: schedules.newsletter,
			persona_id: persona?.id || "",
			campaign,
			ai_model: "astro:campaign-builder",
			source_research_job_id: sourceResearchId,
			source_references: sources.text,
			source_reference_data: sources.data,
			image_prompt: prompt,
			image_generation_status: "none",
		});
		saved.newsletter_draft_ids.push(draft.id);
		items.push({
			id: draft.id,
			channel: "newsletter",
			content_type: "newsletter",
			title: draft.title,
			status: draft.status,
			scheduled_at: draft.scheduled_at,
			image_prompt: draft.image_prompt,
			source_references: draft.source_references,
		});
	}

	for (const channel of channels.filter((item): item is SocialContentChannel => socialChannels.includes(item as SocialContentChannel))) {
		const title = `${channelLabels[channel]}: ${topic}`;
		const body = socialBody({ channel, ...common });
		const prompt = imagePrompt({ business, topic, goal, offer, personaLabel, channel });
		const item: SocialContentItem = saveSocialContentItem({
			title,
			body,
			channel,
			status,
			scheduled_at: schedules[channel],
			persona_id: persona?.id || "",
			campaign,
			ai_model: "astro:campaign-builder",
			source_research_job_id: sourceResearchId,
			source_references: sources.text,
			source_reference_data: sources.data,
			image_prompt: prompt,
			image_generation_status: "none",
		});
		saved.social_content_item_ids.push(item.id);
		items.push({
			id: item.id,
			channel,
			content_type: "social_post",
			title: item.title,
			status: item.status,
			scheduled_at: item.scheduled_at,
			image_prompt: item.image_prompt,
			source_references: item.source_references,
		});
	}

	return {
		ok: true,
		campaign_id: campaignId,
		campaign,
		summary: summaryForItems(items),
		input: {
			goal,
			offer,
			persona_id: persona?.id || "",
			persona_label: personaLabel,
			topic,
			channels,
			start_date: dateValue(start),
			end_date: dateValue(end),
			cta,
		},
		items,
		saved,
	};
}
