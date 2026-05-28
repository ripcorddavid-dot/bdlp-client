import {
	deleteNewsletterDraft,
	getNewsletterDraft,
	getNewsletterDrafts,
	saveNewsletterDraft,
	updateNewsletterDraft,
	type NewsletterDraft,
} from "./newsletter-db";
import {
	deleteSocialContentItem,
	getSocialContentItem,
	getSocialContentItems,
	saveSocialContentItem,
	updateSocialContentItem,
	type SocialContentItem,
	type SocialContentChannel,
} from "./content-item-db";
import { deleteBlogDraft, getBlogDraft, getBlogDrafts, saveBlogDraft, updateBlogDraft, type BlogDraft } from "./blog-db";

export type ContentChannel = "x" | "linkedin" | "threads" | "newsletter" | "blog";
export type ContentStatus = NewsletterDraft["status"];

export type ContentCalendarItem = {
	id: string;
	title: string;
	body: string;
	preview_text: string;
	content_type: "newsletter" | "social_post" | "blog_post";
	channel: ContentChannel;
	channel_label: string;
	channel_mark: string;
	status: ContentStatus;
	status_label: string;
	scheduled_at: string;
	scheduled_date: string;
	scheduled_month: string;
	display_time: string;
	persona_id: string;
	campaign: string;
	ai_model: string;
	newsletter_template_id: string;
	source_research_job_id: string;
	image_prompt: string;
	image_media_asset_id: string;
	image_url: string;
	image_generation_status: string;
	image_generation_error: string;
	seo_title?: string;
	meta_description?: string;
	slug?: string;
	natural_keywords?: string;
	excerpt?: string;
	source_references?: string;
	source_reference_data?: string;
	source_count: number;
	human_voice_score?: number;
	human_voice_warnings?: string;
	editorial_package?: string;
	publish_readiness_score?: number;
	approval_warnings?: string;
	approval_blocker_count: number;
	origin_label: string;
	origin_type: string;
	package_label: string;
	published_url: string;
	published_at: string;
	published_provider: string;
	external_id: string;
	created_at: string;
	updated_at: string;
};

export type CalendarDay = {
	key: string;
	day_number: number;
	is_current_month: boolean;
	is_today: boolean;
	items: ContentCalendarItem[];
};

export type ContentCalendarContext = {
	items: ContentCalendarItem[];
	month_items: ContentCalendarItem[];
	unscheduled_items: ContentCalendarItem[];
	days: CalendarDay[];
	weekdays: string[];
	current_month: string;
	current_month_label: string;
	previous_month: string;
	next_month: string;
	today_month: string;
	counts: {
		total: number;
		scheduled: number;
		unscheduled: number;
		review: number;
		approved: number;
		published: number;
	};
	channel_counts: Record<ContentChannel, number>;
	status_counts: Record<ContentStatus, number>;
};

export type ContentCalendarContextOptions = {
	statuses?: ContentStatus[];
};

export type CalendarItemInput = {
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
	newsletter_template_id?: unknown;
	source_research_job_id?: unknown;
	image_prompt?: unknown;
	image_media_asset_id?: unknown;
	image_url?: unknown;
	image_generation_status?: unknown;
	image_generation_error?: unknown;
	source_references?: unknown;
	source_reference_data?: unknown;
	human_voice_score?: unknown;
	human_voice_warnings?: unknown;
	publish_readiness_score?: unknown;
	approval_warnings?: unknown;
};

export const contentStatusLabels: Record<ContentStatus, string> = {
	draft: "Draft",
	review: "Review",
	approved: "Approved",
	sending: "Sending",
	published: "Published",
	failed: "Failed",
};

export const contentChannelProfiles: Record<
	ContentChannel,
	{
		label: string;
		mark: string;
		className: string;
	}
> = {
	x: { label: "X", mark: "X", className: "x" },
	linkedin: { label: "LinkedIn", mark: "L", className: "linkedin" },
	threads: { label: "Threads", mark: "T", className: "threads" },
	newsletter: { label: "Newsletter", mark: "M", className: "newsletter" },
	blog: { label: "Blog", mark: "B", className: "blog" },
};

const contentStatuses: ContentStatus[] = ["draft", "review", "approved", "sending", "published", "failed"];
const contentChannels: ContentChannel[] = ["x", "linkedin", "threads", "newsletter", "blog"];
const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function pad(value: number): string {
	return String(value).padStart(2, "0");
}

function monthKey(date: Date): string {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

function dateKey(date: Date): string {
	return `${monthKey(date)}-${pad(date.getDate())}`;
}

function parseCalendarMonth(value: string | null | undefined): Date {
	const match = /^(\d{4})-(\d{2})$/.exec(String(value || "").trim());
	if (match) {
		const year = Number(match[1]);
		const month = Number(match[2]);
		if (year >= 2000 && month >= 1 && month <= 12) {
			return new Date(year, month - 1, 1);
		}
	}

	const now = new Date();
	return new Date(now.getFullYear(), now.getMonth(), 1);
}

function addMonths(date: Date, offset: number): Date {
	return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

function htmlToText(value: string): string {
	return value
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

function shortText(value: string, maxWords: number): string {
	const words = value.split(/\s+/).filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function warningLines(value: unknown): string[] {
	return String(value || "")
		.split(/\n+/)
		.map((line) => line.trim())
		.filter((line) => line && !/^none$/i.test(line));
}

function sourceCount(value: unknown): number {
	const raw = String(value || "").trim();
	if (!raw) return 0;
	if (raw.startsWith("[") || raw.startsWith("{")) {
		try {
			const parsed = JSON.parse(raw);
			if (Array.isArray(parsed)) return parsed.length;
			if (parsed && typeof parsed === "object") return 1;
		} catch {
			return raw.split(/\n+/).filter(Boolean).length;
		}
	}
	return raw.split(/\n+/).filter(Boolean).length;
}

function originForItem(input: { ai_model: string; campaign: string; title: string }): { origin_label: string; origin_type: string; package_label: string } {
	const model = input.ai_model || "";
	const campaign = input.campaign || "";
	if (model === "astro:automation-recipes") {
		return { origin_label: "Automation Recipe", origin_type: "automation", package_label: campaign || "Automation recipe run" };
	}
	if (model === "astro:lead-funnel-builder" || campaign.startsWith("Lead Funnel -")) {
		return { origin_label: "Lead Funnel", origin_type: "funnel", package_label: campaign || "Lead funnel package" };
	}
	if (model === "astro:repurposing-engine") {
		return { origin_label: "Repurposing", origin_type: "repurposing", package_label: campaign || "Repurposed content package" };
	}
	if (model === "astro:campaign-builder") {
		return { origin_label: "Campaign", origin_type: "campaign", package_label: campaign || "Campaign package" };
	}
	if (model === "astro:content-calendar") {
		return { origin_label: "Manual", origin_type: "manual", package_label: "Single post" };
	}
	if (model.includes("newsletter")) {
		return { origin_label: "Newsletter Builder", origin_type: "newsletter", package_label: campaign || "Newsletter draft" };
	}
	return { origin_label: "Generated", origin_type: "generated", package_label: campaign || input.title || "Generated item" };
}

function normalizeStatus(value: unknown): ContentStatus {
	const status = String(value || "review").trim();
	return contentStatuses.includes(status as ContentStatus) ? (status as ContentStatus) : "review";
}

function normalizeChannel(value: unknown): ContentChannel {
	const channel = String(value || "newsletter").trim();
	return contentChannels.includes(channel as ContentChannel) ? (channel as ContentChannel) : "newsletter";
}

function isSocialChannel(value: unknown): value is SocialContentChannel {
	const channel = normalizeChannel(value);
	return channel === "x" || channel === "linkedin" || channel === "threads";
}

function scheduleDate(value: string): string {
	const match = /^(\d{4}-\d{2}-\d{2})/.exec(value || "");
	return match ? match[1] : "";
}

function scheduleMonth(value: string): string {
	const date = scheduleDate(value);
	return date ? date.slice(0, 7) : "";
}

function displayTime(value: string): string {
	const match = /\s(\d{2}:\d{2})/.exec(value || "");
	return match ? match[1] : "Any time";
}

function toNewsletterInput(input: CalendarItemInput, includeId = false): Partial<Record<keyof NewsletterDraft, unknown>> {
	const output: Partial<Record<keyof NewsletterDraft, unknown>> = {};
	const body = input.body ?? input.copy;

	if (includeId && input.id !== undefined) output.id = input.id;
	if (input.title !== undefined) output.title = input.title;
	if (body !== undefined) output.body = body;
	if (input.status !== undefined) output.status = normalizeStatus(input.status);
	if (input.scheduled_at !== undefined) output.scheduled_at = input.scheduled_at;
	if (input.persona_id !== undefined) output.persona_id = input.persona_id;
	if (input.campaign !== undefined) output.campaign = input.campaign;
	if (input.ai_model !== undefined) output.ai_model = input.ai_model;
	if (input.newsletter_template_id !== undefined) output.newsletter_template_id = input.newsletter_template_id;
	if (input.source_research_job_id !== undefined) output.source_research_job_id = input.source_research_job_id;
	if (input.image_prompt !== undefined) output.image_prompt = input.image_prompt;
	if (input.image_media_asset_id !== undefined) output.image_media_asset_id = input.image_media_asset_id;
	if (input.image_url !== undefined) output.image_url = input.image_url;
	if (input.image_generation_status !== undefined) output.image_generation_status = input.image_generation_status;
	if (input.image_generation_error !== undefined) output.image_generation_error = input.image_generation_error;
	if (input.source_references !== undefined) output.source_references = input.source_references;
	if (input.source_reference_data !== undefined) output.source_reference_data = input.source_reference_data;
	if (input.human_voice_score !== undefined) output.human_voice_score = input.human_voice_score;
	if (input.human_voice_warnings !== undefined) output.human_voice_warnings = input.human_voice_warnings;
	if (input.publish_readiness_score !== undefined) output.publish_readiness_score = input.publish_readiness_score;
	if (input.approval_warnings !== undefined) output.approval_warnings = input.approval_warnings;

	return output;
}

function toSocialInput(input: CalendarItemInput, includeId = false): Parameters<typeof saveSocialContentItem>[0] {
	const output: Parameters<typeof saveSocialContentItem>[0] = {};
	const body = input.body ?? input.copy;

	if (includeId && input.id !== undefined) output.id = input.id;
	if (input.title !== undefined) output.title = input.title;
	if (body !== undefined) output.body = body;
	if (input.channel !== undefined) output.channel = input.channel;
	if (input.status !== undefined) output.status = normalizeStatus(input.status);
	if (input.scheduled_at !== undefined) output.scheduled_at = input.scheduled_at;
	if (input.persona_id !== undefined) output.persona_id = input.persona_id;
	if (input.campaign !== undefined) output.campaign = input.campaign;
	if (input.ai_model !== undefined) output.ai_model = input.ai_model;
	if (input.source_kimi_job_id !== undefined) output.source_kimi_job_id = input.source_kimi_job_id;
	if (input.source_artifact_id !== undefined) output.source_artifact_id = input.source_artifact_id;
	if (input.source_research_job_id !== undefined) output.source_research_job_id = input.source_research_job_id;
	if (input.image_prompt !== undefined) output.image_prompt = input.image_prompt;
	if (input.image_media_asset_id !== undefined) output.image_media_asset_id = input.image_media_asset_id;
	if (input.image_url !== undefined) output.image_url = input.image_url;
	if (input.image_generation_status !== undefined) output.image_generation_status = input.image_generation_status;
	if (input.image_generation_error !== undefined) output.image_generation_error = input.image_generation_error;
	if (input.source_references !== undefined) output.source_references = input.source_references;
	if (input.source_reference_data !== undefined) output.source_reference_data = input.source_reference_data;
	if (input.human_voice_score !== undefined) output.human_voice_score = input.human_voice_score;
	if (input.human_voice_warnings !== undefined) output.human_voice_warnings = input.human_voice_warnings;
	if (input.publish_readiness_score !== undefined) output.publish_readiness_score = input.publish_readiness_score;
	if (input.approval_warnings !== undefined) output.approval_warnings = input.approval_warnings;

	return output;
}

function toBlogInput(input: CalendarItemInput, includeId = false): Parameters<typeof saveBlogDraft>[0] {
	const output: Parameters<typeof saveBlogDraft>[0] = {};
	const body = input.body ?? input.copy;

	if (includeId && input.id !== undefined) output.id = input.id;
	if (input.title !== undefined) output.title = input.title;
	if (body !== undefined) output.body = body;
	if (input.status !== undefined) output.status = normalizeStatus(input.status);
	if (input.scheduled_at !== undefined) output.scheduled_at = input.scheduled_at;
	if (input.persona_id !== undefined) output.persona_id = input.persona_id;
	if (input.campaign !== undefined) output.campaign = input.campaign;
	if (input.ai_model !== undefined) output.ai_model = input.ai_model;
	if (input.source_kimi_job_id !== undefined) output.source_kimi_job_id = input.source_kimi_job_id;
	if (input.source_artifact_id !== undefined) output.source_artifact_id = input.source_artifact_id;
	if (input.source_research_job_id !== undefined) output.source_research_job_id = input.source_research_job_id;
	if (input.image_prompt !== undefined) output.image_prompt = input.image_prompt;
	if (input.image_media_asset_id !== undefined) output.image_media_asset_id = input.image_media_asset_id;
	if (input.image_url !== undefined) output.image_url = input.image_url;
	if (input.image_generation_status !== undefined) output.image_generation_status = input.image_generation_status;
	if (input.image_generation_error !== undefined) output.image_generation_error = input.image_generation_error;
	if (input.source_references !== undefined) output.source_references = input.source_references;
	if (input.source_reference_data !== undefined) output.source_reference_data = input.source_reference_data;
	if (input.human_voice_score !== undefined) output.human_voice_score = input.human_voice_score;
	if (input.human_voice_warnings !== undefined) output.human_voice_warnings = input.human_voice_warnings;
	if (input.publish_readiness_score !== undefined) output.publish_readiness_score = input.publish_readiness_score;
	if (input.approval_warnings !== undefined) output.approval_warnings = input.approval_warnings;

	return output;
}

function sortCalendarItems(items: ContentCalendarItem[]): ContentCalendarItem[] {
	return [...items].sort((left, right) => {
		const leftSchedule = left.scheduled_at || "9999-12-31 23:59:59";
		const rightSchedule = right.scheduled_at || "9999-12-31 23:59:59";
		const scheduleSort = leftSchedule.localeCompare(rightSchedule);
		if (scheduleSort !== 0) return scheduleSort;
		return right.updated_at.localeCompare(left.updated_at);
	});
}

function emptyStatusCounts(): Record<ContentStatus, number> {
	return {
		draft: 0,
		review: 0,
		approved: 0,
		sending: 0,
		published: 0,
		failed: 0,
	};
}

function emptyChannelCounts(): Record<ContentChannel, number> {
	return {
		x: 0,
		linkedin: 0,
		threads: 0,
		newsletter: 0,
		blog: 0,
	};
}

export function draftToCalendarItem(draft: NewsletterDraft): ContentCalendarItem {
	const profile = contentChannelProfiles.newsletter;
	const status = normalizeStatus(draft.status);
	const scheduledDate = scheduleDate(draft.scheduled_at);
	const preview = shortText(htmlToText(draft.body), 24) || "No preview copy yet.";
	const origin = originForItem({ ai_model: draft.ai_model, campaign: draft.campaign, title: draft.title });

	return {
		id: draft.id,
		title: draft.title || "Untitled newsletter draft",
		body: draft.body,
		preview_text: preview,
		content_type: "newsletter",
		channel: "newsletter",
		channel_label: profile.label,
		channel_mark: profile.mark,
		status,
		status_label: contentStatusLabels[status],
		scheduled_at: draft.scheduled_at,
		scheduled_date: scheduledDate,
		scheduled_month: scheduleMonth(draft.scheduled_at),
		display_time: displayTime(draft.scheduled_at),
		persona_id: draft.persona_id,
		campaign: draft.campaign,
		ai_model: draft.ai_model,
		newsletter_template_id: draft.newsletter_template_id,
		source_research_job_id: draft.source_research_job_id,
		image_prompt: draft.image_prompt,
		image_media_asset_id: draft.image_media_asset_id,
		image_url: draft.image_url,
		image_generation_status: draft.image_generation_status,
		image_generation_error: draft.image_generation_error,
		source_references: draft.source_references,
		source_reference_data: draft.source_reference_data,
		source_count: sourceCount(draft.source_reference_data || draft.source_references),
		human_voice_score: draft.human_voice_score,
		human_voice_warnings: draft.human_voice_warnings,
		publish_readiness_score: draft.publish_readiness_score,
		approval_warnings: draft.approval_warnings,
		approval_blocker_count: warningLines(`${draft.human_voice_warnings}\n${draft.approval_warnings}`).length,
		...origin,
		published_url: "",
		published_at: "",
		published_provider: "",
		external_id: "",
		created_at: draft.created_at,
		updated_at: draft.updated_at,
	};
}

export function socialContentItemToCalendarItem(item: SocialContentItem): ContentCalendarItem {
	const profile = contentChannelProfiles[item.channel];
	const status = normalizeStatus(item.status);
	const scheduledDate = scheduleDate(item.scheduled_at);
	const preview = shortText(htmlToText(item.body), 24) || "No preview copy yet.";
	const origin = originForItem({ ai_model: item.ai_model, campaign: item.campaign, title: item.title });

	return {
		id: item.id,
		title: item.title || "Untitled social post",
		body: item.body,
		preview_text: preview,
		content_type: "social_post",
		channel: item.channel,
		channel_label: profile.label,
		channel_mark: profile.mark,
		status,
		status_label: contentStatusLabels[status],
		scheduled_at: item.scheduled_at,
		scheduled_date: scheduledDate,
		scheduled_month: scheduleMonth(item.scheduled_at),
		display_time: displayTime(item.scheduled_at),
		persona_id: item.persona_id,
		campaign: item.campaign,
		ai_model: item.ai_model,
		newsletter_template_id: "",
		source_research_job_id: item.source_research_job_id,
		image_prompt: item.image_prompt,
		image_media_asset_id: item.image_media_asset_id,
		image_url: item.image_url,
		image_generation_status: item.image_generation_status,
		image_generation_error: item.image_generation_error,
		source_references: item.source_references,
		source_reference_data: item.source_reference_data,
		source_count: sourceCount(item.source_reference_data || item.source_references),
		human_voice_score: item.human_voice_score,
		human_voice_warnings: item.human_voice_warnings,
		publish_readiness_score: item.publish_readiness_score,
		approval_warnings: item.approval_warnings,
		approval_blocker_count: warningLines(`${item.human_voice_warnings}\n${item.approval_warnings}`).length,
		...origin,
		published_url: "",
		published_at: "",
		published_provider: "",
		external_id: "",
		created_at: item.created_at,
		updated_at: item.updated_at,
	};
}

export function blogDraftToCalendarItem(draft: BlogDraft): ContentCalendarItem {
	const profile = contentChannelProfiles.blog;
	const status = normalizeStatus(draft.status);
	const scheduledDate = scheduleDate(draft.scheduled_at);
	const preview = shortText(htmlToText(draft.body), 24) || "No preview copy yet.";
	const origin = originForItem({ ai_model: draft.ai_model, campaign: draft.campaign, title: draft.title });

	return {
		id: draft.id,
		title: draft.title || "Untitled blog draft",
		body: draft.body,
		preview_text: preview,
		content_type: "blog_post",
		channel: "blog",
		channel_label: profile.label,
		channel_mark: profile.mark,
		status,
		status_label: contentStatusLabels[status],
		scheduled_at: draft.scheduled_at,
		scheduled_date: scheduledDate,
		scheduled_month: scheduleMonth(draft.scheduled_at),
		display_time: displayTime(draft.scheduled_at),
		persona_id: draft.persona_id,
		campaign: draft.campaign,
		ai_model: draft.ai_model,
		newsletter_template_id: "",
		source_research_job_id: draft.source_research_job_id,
		image_prompt: draft.image_prompt,
		image_media_asset_id: draft.image_media_asset_id,
		image_url: draft.image_url,
		image_generation_status: draft.image_generation_status,
		image_generation_error: draft.image_generation_error,
		seo_title: draft.seo_title,
		meta_description: draft.meta_description,
		slug: draft.slug,
		natural_keywords: draft.natural_keywords,
		excerpt: draft.excerpt,
		source_references: draft.source_references,
		source_reference_data: draft.source_reference_data,
		source_count: sourceCount(draft.source_reference_data || draft.source_references),
		human_voice_score: draft.human_voice_score,
		human_voice_warnings: draft.human_voice_warnings,
		editorial_package: draft.editorial_package,
		publish_readiness_score: draft.publish_readiness_score,
		approval_warnings: draft.approval_warnings,
		approval_blocker_count: warningLines(`${draft.human_voice_warnings}\n${draft.approval_warnings}`).length,
		...origin,
		published_url: draft.published_url,
		published_at: draft.published_at,
		published_provider: draft.published_provider,
		external_id: draft.external_id,
		created_at: draft.created_at,
		updated_at: draft.updated_at,
	};
}

export function getCalendarItems(limit = 240): ContentCalendarItem[] {
	const newsletters = getNewsletterDrafts(limit).map(draftToCalendarItem);
	const socialItems = getSocialContentItems(limit).map(socialContentItemToCalendarItem);
	const blogItems = getBlogDrafts(limit).map(blogDraftToCalendarItem);
	return sortCalendarItems([...newsletters, ...socialItems, ...blogItems]).slice(0, Math.max(1, Math.min(500, limit)));
}

export function getCalendarItem(id: string): ContentCalendarItem | null {
	const draft = getNewsletterDraft(id);
	if (draft) return draftToCalendarItem(draft);

	const item = getSocialContentItem(id);
	if (item) return socialContentItemToCalendarItem(item);

	const blog = getBlogDraft(id);
	return blog ? blogDraftToCalendarItem(blog) : null;
}

export function saveCalendarItem(input: CalendarItemInput): ContentCalendarItem {
	const channel = normalizeChannel(input.channel);
	if (isSocialChannel(channel)) {
		return socialContentItemToCalendarItem(
			saveSocialContentItem({
				...toSocialInput({ ...input, channel }, true),
				ai_model: input.ai_model ?? "astro:content-calendar",
			}),
		);
	}
	if (channel === "blog") {
		return blogDraftToCalendarItem(
			saveBlogDraft({
				...toBlogInput(input, true),
				ai_model: input.ai_model ?? "astro:content-calendar",
			}),
		);
	}

	return draftToCalendarItem(
		saveNewsletterDraft({
			...toNewsletterInput(input, true),
			ai_model: input.ai_model ?? "astro:content-calendar",
		}),
	);
}

export function updateCalendarItem(id: string, input: CalendarItemInput): ContentCalendarItem {
	const draft = getNewsletterDraft(id);
	if (draft) {
		return draftToCalendarItem(updateNewsletterDraft(id, toNewsletterInput(input)));
	}

	const item = getSocialContentItem(id);
	if (item) {
		return socialContentItemToCalendarItem(updateSocialContentItem(id, toSocialInput(input)));
	}

	const blog = getBlogDraft(id);
	if (blog) {
		return blogDraftToCalendarItem(updateBlogDraft(id, toBlogInput(input)));
	}

	throw new Error("Calendar item not found.");
}

export function deleteCalendarItem(id: string): boolean {
	return deleteNewsletterDraft(id) || deleteSocialContentItem(id) || deleteBlogDraft(id);
}

export function prepareCalendarContext(monthValue?: string | null, options: ContentCalendarContextOptions = {}): ContentCalendarContext {
	const selectedMonth = parseCalendarMonth(monthValue);
	const currentMonth = monthKey(selectedMonth);
	const today = dateKey(new Date());
	const allowedStatuses = new Set(options.statuses || contentStatuses);
	const items = getCalendarItems().filter((item) => allowedStatuses.has(item.status));
	const monthItems = items.filter((item) => item.scheduled_month === currentMonth);
	const unscheduledItems = items.filter((item) => !item.scheduled_at);
	const statusCounts = emptyStatusCounts();
	const channelCounts = emptyChannelCounts();
	const itemsByDate = new Map<string, ContentCalendarItem[]>();

	for (const item of items) {
		statusCounts[item.status] += 1;
		channelCounts[item.channel] += 1;
	}

	for (const item of monthItems) {
		const dayItems = itemsByDate.get(item.scheduled_date) || [];
		dayItems.push(item);
		itemsByDate.set(item.scheduled_date, dayItems);
	}

	const firstDay = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth(), 1);
	const daysInMonth = new Date(selectedMonth.getFullYear(), selectedMonth.getMonth() + 1, 0).getDate();
	const days: CalendarDay[] = [];

	for (let index = 0; index < firstDay.getDay(); index += 1) {
		days.push({
			key: `empty-start-${index}`,
			day_number: 0,
			is_current_month: false,
			is_today: false,
			items: [],
		});
	}

	for (let day = 1; day <= daysInMonth; day += 1) {
		const cellDate = `${currentMonth}-${pad(day)}`;
		days.push({
			key: cellDate,
			day_number: day,
			is_current_month: true,
			is_today: cellDate === today,
			items: itemsByDate.get(cellDate) || [],
		});
	}

	while (days.length % 7 !== 0) {
		days.push({
			key: `empty-end-${days.length}`,
			day_number: 0,
			is_current_month: false,
			is_today: false,
			items: [],
		});
	}

	return {
		items,
		month_items: monthItems,
		unscheduled_items: unscheduledItems,
		days,
		weekdays,
		current_month: currentMonth,
		current_month_label: selectedMonth.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
		previous_month: monthKey(addMonths(selectedMonth, -1)),
		next_month: monthKey(addMonths(selectedMonth, 1)),
		today_month: monthKey(new Date()),
		counts: {
			total: items.length,
			scheduled: items.filter((item) => Boolean(item.scheduled_at)).length,
			unscheduled: unscheduledItems.length,
			review: statusCounts.review,
			approved: statusCounts.approved,
			published: statusCounts.published,
		},
		channel_counts: channelCounts,
		status_counts: statusCounts,
	};
}
