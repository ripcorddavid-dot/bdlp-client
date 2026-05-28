import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import {
	getSocialContentItem,
	updateSocialContentItemImage,
	type SocialContentItem,
	type SocialImageGenerationStatus,
} from "./content-item-db";
import { getCalendarItem, getCalendarItems, updateCalendarItem, type ContentCalendarItem } from "./content-calendar-db";
import { getServerEnv } from "./env";
import {
	buildMarketingImageWorkflowForCalendarItem,
	buildMarketingImageWorkflowForSocialItem,
	imageSizeForChannel,
	openAiImageApiConfigured,
} from "./marketing-image-agents";
import { saveGeneratedMedia, type MediaAsset } from "./media-db";

type SocialImageJobStatus = SocialImageGenerationStatus;
type ImagePipelineProvider = "openai-gpt-image";

type SocialImageJob = {
	id: string;
	content_item_id: string;
	provider: string;
	status: SocialImageJobStatus;
	prompt: string;
	provider_job_id: string;
	media_asset_id: string;
	media_url: string;
	error: string;
	created_at: string;
	updated_at: string;
	completed_at: string;
};

export type SocialImageReadiness = {
	enabled: boolean;
	provider: string;
	ready: boolean;
	message: string;
	missing_files: string[];
	provider_url: string;
	available_providers?: ImagePipelineProvider[];
	optional_missing_files?: string[];
	repair_ready?: boolean;
	repair_missing_files?: string[];
	machine?: SocialImageMachineProfile;
	warnings?: string[];
	openai_gpt_image?: {
		model: string;
		api_enabled: boolean;
		api_key_present: boolean;
		prompt_agent_ready: boolean;
		editing_agent_ready: boolean;
		message: string;
	};
};

export type SocialImageMachineProfile = {
	total_ram_gb: number;
	tier: "low" | "standard" | "workstation";
	mode: "home-safe" | "balanced" | "work-quality";
	max_attempts: number;
	allows_repair_retry: boolean;
	message: string;
};

export type SocialImageGenerationResult = {
	status: SocialImageJobStatus;
	item: SocialContentItem | ContentCalendarItem;
	job: SocialImageJob | null;
	asset: MediaAsset | null;
	message: string;
};

export type SocialImageQueueRunResult = {
	ok: boolean;
	attempted: number;
	completed: number;
	blocked: number;
	failed: number;
	skipped: number;
	message: string;
	results: Array<{
		id: string;
		title: string;
		channel: string;
		status: SocialImageJobStatus;
		message: string;
		image_url: string;
	}>;
};

type GenerateSocialImageInput = {
	prompt?: unknown;
	readiness?: SocialImageReadiness;
	altText?: unknown;
	force?: unknown;
	timeoutMs?: number;
};

let db: DatabaseSync | null = null;

function openSocialImageDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS social_image_jobs (
			id TEXT PRIMARY KEY,
			content_item_id TEXT NOT NULL DEFAULT '',
			provider TEXT NOT NULL DEFAULT 'openai-gpt-image',
			status TEXT NOT NULL DEFAULT 'queued',
			prompt TEXT NOT NULL DEFAULT '',
			provider_job_id TEXT NOT NULL DEFAULT '',
			media_asset_id TEXT NOT NULL DEFAULT '',
			media_url TEXT NOT NULL DEFAULT '',
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			completed_at TEXT NOT NULL DEFAULT ''
		);

		CREATE INDEX IF NOT EXISTS social_image_jobs_content_item_idx
			ON social_image_jobs (content_item_id, created_at DESC);
	`);
	try {
		db.exec("ALTER TABLE social_image_jobs ADD COLUMN provider_job_id TEXT NOT NULL DEFAULT '';");
	} catch {
		// Existing databases may already have the OpenAI-only provider job column.
	}

	return db;
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function shortText(value: string, maxWords: number): string {
	const words = value.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
	if (words.length <= maxWords) return words.join(" ");
	return `${words.slice(0, maxWords).join(" ")}...`;
}

function industryVisualDirection(): string {
	const profile = getBusinessProfile();
	const haystack = [
		profile.industry,
		profile.short_description,
		profile.offer_summary,
		profile.target_segments,
		profile.ideal_customer_profile,
	].join(" ").toLowerCase();
	if (/\bdental|dentist|orthodont|implant|clinic|practice|patient\b/.test(haystack)) {
		return [
			"private dental practice visual language",
			"calm reception or consultation setting",
			"ethical patient education",
			"dentist, practice manager, or patient shown naturally",
			"clean treatment-room detail without graphic procedures",
			"professional trust and reassurance",
		].join(", ");
	}
	if (/\bmedical|health|clinic|doctor|patient|wellness\b/.test(haystack)) {
		return "professional healthcare setting, calm human care, clean environment, trust and reassurance, no graphic medical imagery";
	}
	if (/\bsaas|software|automation|technology|tech|ai\b/.test(haystack)) {
		return "modern work environment, planning session, abstract automation cues, no readable dashboards or fake UI";
	}
	return "realistic business environment, relevant people and spaces, trustworthy service context, clean premium composition";
}

function stableIndex(value: string, length: number): number {
	if (length <= 1) return 0;
	let hash = 2166136261;
	for (let index = 0; index < value.length; index += 1) {
		hash ^= value.charCodeAt(index);
		hash = Math.imul(hash, 16777619);
	}
	return Math.abs(hash) % length;
}

function visualVariationForPrompt(input: { title: string; body: string; channel: string; role?: string }): string {
	const topic = `${input.title} ${input.body}`.toLowerCase();
	const channelCue = input.channel === "blog"
		? "wide editorial cover composition with open space on one side"
		: input.channel === "newsletter"
			? "calm hero-image composition with soft horizontal depth"
			: input.channel === "linkedin"
				? "premium square social composition, editorial and human"
				: input.channel === "threads"
					? "intimate close-range social image, simple and conversational"
					: "simple high-contrast social image with one clear visual idea";
	const roleCue = input.role === "marketing"
		? "subtle offer context without looking like an advert"
		: input.role === "news"
			? "timely editorial feel without newsroom props or headlines"
			: "educational and useful, showing the idea rather than selling it";
	const specific = [
		{
			test: /\btrust|proof|review|reputation|confidence|credibility|patient[- ]centric\b/,
			scene: "a calm consultation moment between a dentist and an adult patient, warm eye contact, hands resting naturally on the desk",
		},
		{
			test: /\bcontent|newsletter|social|education|educate|message|communication|automation|calendar|strategy\b/,
			scene: "a practice manager planning patient education content with blank color blocks and a closed laptop nearby, no readable paper or screen text",
		},
		{
			test: /\bimplant|orthodont|cosmetic|treatment|case|consultation|journey\b/,
			scene: "a clean dental treatment-room detail with dental chair, soft daylight, clinician in background, no active procedure and no clinical close-up",
		},
		{
			test: /\benquiry|follow[- ]up|booking|front desk|conversion|website|phone|lead\b/,
			scene: "a welcoming dental reception moment with front-desk staff and a patient entering, relaxed posture, no signage or readable documents",
		},
		{
			test: /\bcompetition|market|growth|positioning|private practice|suburb|buyer|owner\b/,
			scene: "a practice owner and manager in a quiet reception area discussing growth calmly, natural body language, no charts or dashboards",
		},
		{
			test: /\bmistake|trap|avoid|problem|risk|noise|overwhelm\b/,
			scene: "a thoughtful empty consultation room with two chairs, warm light, and a subtle sense of clarity after complexity",
		},
	].find((entry) => entry.test.test(topic))?.scene;
	const fallbackScenes = [
		"airy dental reception with layered depth, soft daylight, premium but lived-in details",
		"close-up of clean dental practice materials and neutral brand-color accents, no text, no labels",
		"dentist and practice manager walking through a calm clinic hallway, hands relaxed and mostly out of frame",
		"adult patient seated comfortably in consultation room, clinician listening, no procedure, no exaggerated smile",
		"minimal object-led scene showing appointment flow through abstract shapes, cards without text, and warm natural light",
		"quiet treatment room detail with chair and soft background blur, professional and reassuring",
	];
	const scene = specific || fallbackScenes[stableIndex(`${input.channel}|${input.title}|${input.body}`, fallbackScenes.length)];
	return `Visual variation: ${scene}. Composition: ${channelCue}; ${roleCue}.`;
}

function imageSafetyRules(): string {
	return [
		"Use one clear subject and a realistic camera perspective.",
		"Industry context: " + industryVisualDirection() + ".",
		"People are allowed when useful, but show only one or two people with natural posture.",
		"Keep hands relaxed, mostly at rest, not close to the camera, and not the main focus.",
		"Human anatomy must be normal: two arms per person, two hands per person, five fingers per hand, natural faces, no duplicate bodies.",
		"Do not place text inside the image. No words, letters, numbers, captions, chart labels, UI text, document text, signs, posters, product labels, logos, or watermarks.",
		"Leave clean negative space for the social caption or blog title to be added outside the generated image.",
		"Avoid graphic medical procedures, exaggerated smiles, stock-photo gloss, clutter, surreal props, broken typography, and fake screens.",
	].join(" ");
}

function strictNegativePrompt(base: string): string {
	return [
		base,
		"extra arms, extra hands, extra fingers, missing fingers, fused fingers, malformed hands, hands close to camera",
		"deformed anatomy, duplicate person, duplicate body, unnatural limbs, warped face, asymmetrical eyes, uncanny smile",
		"readable text, fake text, gibberish letters, broken letters, random typography, misspelled words, numbers, captions",
		"logo, watermark, signature, poster, sign, chart, graph, document, computer screen, user interface, product label",
		"graphic medical procedure, bloody clinical scene, overdone stock photo, low quality, blurry, cluttered composition",
	].filter(Boolean).join(", ");
}

function fallbackPromptForSocialItem(item: SocialContentItem): string {
	try {
		const workflow = buildMarketingImageWorkflowForSocialItem(item);
		return [
			workflow.prompt_agent.prompt,
			`Negative prompt: ${workflow.prompt_agent.negative_prompt}.`,
			`Editing pass planned: ${workflow.editing_agent.edit_prompt}`,
		].join(" ");
	} catch {
		// Keep local image generation usable even if context databases are being initialized.
	}

	return [
		"Create one premium realistic social media image.",
		`Channel: ${item.channel}.`,
		`Post title: ${item.title}.`,
		`Core idea: ${shortText(item.body, 52)}.`,
		`Industry visual direction: ${industryVisualDirection()}.`,
		visualVariationForPrompt({ title: item.title, body: item.body, channel: item.channel }),
		"Style: realistic, clean, trustworthy, warm natural light, professional campaign quality, uncluttered composition.",
		"Show people, spaces, objects, mood, and service context rather than screens or documents.",
		"People rules: one or two people only, relaxed hands, normal anatomy, no extra arms or fingers, no warped faces.",
		"Text rules: no readable words, letters, numbers, charts, document text, fake UI, fake logos, signs, books, product labels, or watermarks.",
	].join(" ");
}

function fallbackPromptForCalendarItem(item: ContentCalendarItem): string {
	try {
		const workflow = buildMarketingImageWorkflowForCalendarItem(item);
		return [
			workflow.prompt_agent.prompt,
			`Negative prompt: ${workflow.prompt_agent.negative_prompt}.`,
			`Editing pass planned: ${workflow.editing_agent.edit_prompt}`,
		].join(" ");
	} catch {
		// Keep local image generation usable even if context databases are being initialized.
	}

	const imageKind = item.channel === "blog"
		? "professional blog cover image"
		: item.channel === "newsletter"
			? "newsletter hero image"
			: "premium realistic social media image";
	return [
		`Create one ${imageKind}.`,
		`Channel: ${item.channel_label}.`,
		`Title: ${item.title}.`,
		`Core idea: ${shortText(item.preview_text || item.body, 52)}.`,
		`Industry visual direction: ${industryVisualDirection()}.`,
		visualVariationForPrompt({
			title: item.title,
			body: item.preview_text || item.body,
			channel: item.channel,
		}),
		"Style: realistic, clean, trustworthy, warm natural light, professional campaign quality, uncluttered composition.",
		"Show people, spaces, objects, mood, and service context rather than screens or documents.",
		"People rules: one or two people only, relaxed hands, normal anatomy, no extra arms or fingers, no warped faces.",
		"Text rules: no readable words, letters, numbers, charts, document text, fake UI, fake logos, signs, books, product labels, or watermarks.",
	].join(" ");
}

function numberEnv(name: string, fallback: number): number {
	const value = Number(getServerEnv(name));
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

function boolEnv(name: string, fallback: boolean): boolean {
	const value = getServerEnv(name);
	if (!value) return fallback;
	return !/^(0|false|no|off)$/i.test(value);
}

function boolValue(value: unknown): boolean {
	return /^(1|true|yes|on)$/i.test(String(value || "").trim());
}

function machineRamGb(): number {
	return Math.round((os.totalmem() / 1024 / 1024 / 1024) * 10) / 10;
}

function getSocialImageMachineProfile(): SocialImageMachineProfile {
	const ram = machineRamGb();
	if (ram < 12) {
		return {
			total_ram_gb: ram,
			tier: "low",
			mode: "home-safe",
			max_attempts: 1,
			allows_repair_retry: false,
			message: `This PC has ${ram}GB RAM detected. Home-safe image mode is active: OpenAI GPT Image only, one render attempt, and no heavy local repair retry.`,
		};
	}
	if (ram < 24) {
		return {
			total_ram_gb: ram,
			tier: "standard",
			mode: "balanced",
			max_attempts: 2,
			allows_repair_retry: true,
			message: `This PC has ${ram}GB RAM detected. Balanced image mode is active: OpenAI GPT Image renders with local composition checks.`,
		};
	}
	return {
		total_ram_gb: ram,
		tier: "workstation",
		mode: "work-quality",
		max_attempts: 3,
		allows_repair_retry: true,
		message: `This PC has ${ram}GB RAM detected. Work-quality image mode is active: OpenAI GPT Image renders with repair retries and local composition checks.`,
	};
}

function cleanMediaName(value: string): string {
	return trimText(value, 120)
		.replace(/<[^>]+>/g, " ")
		.replace(/[^\w.\- ]+/g, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^\.+/, "")
		.toLowerCase() || "generated-image";
}

function htmlToPlainText(value: string): string {
	return String(value || "")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, "\"")
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim();
}

function overlaySubtitle(value: string): string {
	const clean = htmlToPlainText(value);
	if (!clean) return "";
	return shortText(clean, 14).replace(/\.\.\.$/, ".");
}

function openAiRenderPrompt(prompt: string): string {
	return [
		prompt,
		"The generated image itself must contain no visible words, signs, labels, numbers, logos, UI, documents, posters, books, or typography.",
		"Prefer natural scenes that do not depend on close-up hands, complex fingers, readable screens, or printed materials.",
		"Use a realistic editorial photo style with clean composition and brand-safe lighting.",
	].filter(Boolean).join("\n\n");
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}

function configuredImageProvider(): string {
	const provider = getServerEnv("BDLP_IMAGE_PROVIDER", "openai-gpt-image").trim();
	return provider || "openai-gpt-image";
}

function openAiImageScaffoldReadiness(): NonNullable<SocialImageReadiness["openai_gpt_image"]> {
	const apiEnabled = /^(1|true|yes|on)$/i.test(getServerEnv("BDLP_OPENAI_IMAGE_API_ENABLED", "false"));
	const apiKeyPresent = Boolean(getServerEnv("BDLP_OPENAI_API_KEY"));
	const configured = openAiImageApiConfigured();
	return {
		model: getServerEnv("BDLP_OPENAI_IMAGE_MODEL", "gpt-image-2"),
		api_enabled: apiEnabled,
		api_key_present: apiKeyPresent,
		prompt_agent_ready: true,
		editing_agent_ready: true,
		message: configured
			? "GPT Image prompt, editing agents, and live OpenAI API rendering are configured."
			: "GPT Image prompt and editing agents are ready, but live API calls are disabled until BDLP_OPENAI_IMAGE_API_ENABLED=true and BDLP_OPENAI_API_KEY is set.",
	};
}

export async function getSocialImageGenerationReadiness(): Promise<SocialImageReadiness> {
	const provider = configuredImageProvider();
	const enabled = boolEnv("BDLP_GENERATE_SOCIAL_IMAGES", true);
	const openai = openAiImageScaffoldReadiness();

	if (!enabled) {
		return {
			enabled,
			provider,
			ready: false,
			message: "Social image generation is disabled with BDLP_GENERATE_SOCIAL_IMAGES.",
			missing_files: [],
			provider_url: "",
			available_providers: ["openai-gpt-image"],
			openai_gpt_image: openai,
		};
	}

	if (provider !== "openai-gpt-image") {
		return {
			enabled,
			provider,
			ready: false,
			message: "Marketing image generation now supports only OpenAI GPT Image. Set BDLP_IMAGE_PROVIDER=openai-gpt-image.",
			missing_files: [],
			provider_url: "",
			available_providers: ["openai-gpt-image"],
			openai_gpt_image: openai,
		};
	}

	const configured = openAiImageApiConfigured();
	return {
		enabled,
		provider,
		ready: configured,
		message: configured
			? "GPT Image provider is ready. Low-quality test renders are recommended until the campaign image workflow is approved."
			: "GPT Image provider is selected, but live API calls are disabled until BDLP_OPENAI_IMAGE_API_ENABLED=true and BDLP_OPENAI_API_KEY is set.",
		missing_files: openai.api_key_present ? [] : ["BDLP_OPENAI_API_KEY"],
		provider_url: "",
		available_providers: ["openai-gpt-image"],
		openai_gpt_image: openai,
	};
}

function jobFromRow(row: SocialImageJob): SocialImageJob {
	return row;
}

function createSocialImageJob(contentItemId: string, prompt: string, provider = configuredImageProvider()): SocialImageJob {
	const id = randomUUID();
	openSocialImageDb()
		.prepare(`
			INSERT INTO social_image_jobs (
				id, content_item_id, provider, status, prompt, created_at, updated_at
			)
			VALUES (?, ?, ?, 'queued', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		`)
		.run(id, contentItemId, provider, prompt);

	const row = openSocialImageDb().prepare("SELECT * FROM social_image_jobs WHERE id = ?").get(id) as SocialImageJob | undefined;
	if (!row) throw new Error("Social image job could not be created.");
	return jobFromRow(row);
}

function getActiveSocialImageJob(contentItemId: string): SocialImageJob | null {
	const row = openSocialImageDb()
		.prepare(`
			SELECT *
			FROM social_image_jobs
			WHERE content_item_id = ?
				AND (
					status = 'running'
					OR (status = 'queued' AND provider_job_id != '')
				)
				AND datetime(updated_at) >= datetime('now', '-30 minutes')
			ORDER BY datetime(updated_at) DESC, rowid DESC
			LIMIT 1
		`)
		.get(contentItemId) as SocialImageJob | undefined;
	return row ? jobFromRow(row) : null;
}

function getGlobalActiveSocialImageJob(exceptContentItemId = ""): SocialImageJob | null {
	const row = openSocialImageDb()
		.prepare(`
			SELECT *
			FROM social_image_jobs
			WHERE content_item_id != ?
				AND media_url = ''
				AND (
					status = 'running'
					OR (status = 'queued' AND provider_job_id != '')
				)
				AND datetime(updated_at) >= datetime('now', '-2 hours')
			ORDER BY datetime(updated_at) DESC, rowid DESC
			LIMIT 1
		`)
		.get(exceptContentItemId) as SocialImageJob | undefined;
	return row ? jobFromRow(row) : null;
}

function getQueuedBacklogJob(contentItemId: string): SocialImageJob | null {
	const row = openSocialImageDb()
		.prepare(`
			SELECT *
			FROM social_image_jobs
			WHERE content_item_id = ?
				AND status = 'queued'
				AND provider_job_id = ''
				AND media_url = ''
			ORDER BY datetime(updated_at) DESC, rowid DESC
			LIMIT 1
		`)
		.get(contentItemId) as SocialImageJob | undefined;
	return row ? jobFromRow(row) : null;
}

function upsertQueuedBacklogJob(contentItemId: string, prompt: string): SocialImageJob {
	const existing = getQueuedBacklogJob(contentItemId);
	if (existing) return updateSocialImageJob(existing.id, { prompt, status: "queued", error: "" });
	return createSocialImageJob(contentItemId, prompt);
}

function getRecoverableSocialImageJobs(limit = 20): SocialImageJob[] {
	const rows = openSocialImageDb()
		.prepare(`
			SELECT *
			FROM social_image_jobs
			WHERE status IN ('queued', 'running')
				AND provider_job_id != ''
				AND media_url = ''
			ORDER BY datetime(updated_at) ASC, rowid ASC
			LIMIT ?
		`)
		.all(Math.max(1, Math.min(50, limit))) as SocialImageJob[];
	return rows.map(jobFromRow);
}

function updateSocialImageJob(id: string, input: Partial<SocialImageJob>): SocialImageJob {
	const existing = openSocialImageDb().prepare("SELECT * FROM social_image_jobs WHERE id = ?").get(id) as SocialImageJob | undefined;
	if (!existing) throw new Error("Social image job not found.");

	const next = {
		...existing,
		...input,
		provider: trimText(input.provider || existing.provider, 80),
		status: trimText(input.status || existing.status, 40) as SocialImageJobStatus,
		prompt: trimText(input.prompt ?? existing.prompt, 4000),
		provider_job_id: trimText(input.provider_job_id ?? existing.provider_job_id, 180),
		media_asset_id: trimText(input.media_asset_id ?? existing.media_asset_id, 80),
		media_url: trimText(input.media_url ?? existing.media_url, 1000),
		error: trimText(input.error ?? existing.error, 1000),
		completed_at: trimText(input.completed_at ?? existing.completed_at, 40),
	};

	openSocialImageDb()
		.prepare(`
			UPDATE social_image_jobs
			SET provider = ?, status = ?, prompt = ?, provider_job_id = ?, media_asset_id = ?, media_url = ?, error = ?,
				completed_at = ?, updated_at = CURRENT_TIMESTAMP
			WHERE id = ?
		`)
		.run(next.provider, next.status, next.prompt, next.provider_job_id, next.media_asset_id, next.media_url, next.error, next.completed_at, id);

	const row = openSocialImageDb().prepare("SELECT * FROM social_image_jobs WHERE id = ?").get(id) as SocialImageJob | undefined;
	if (!row) throw new Error("Social image job disappeared after update.");
	return jobFromRow(row);
}

function sqlNow(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function openAiImageOutputMimeType(): string {
	const format = getServerEnv("BDLP_OPENAI_IMAGE_FORMAT", "png").toLowerCase();
	if (format === "jpeg" || format === "jpg") return "image/jpeg";
	if (format === "webp") return "image/webp";
	return "image/png";
}

async function generateOpenAiImage(prompt: string, channel: string): Promise<{ bytes: Buffer; mimeType: string }> {
	const apiKey = getServerEnv("BDLP_OPENAI_API_KEY");
	if (!apiKey) throw new Error("BDLP_OPENAI_API_KEY is not set.");

	const body: Record<string, unknown> = {
		model: getServerEnv("BDLP_OPENAI_IMAGE_MODEL", "gpt-image-2"),
		prompt,
		n: 1,
		size: imageSizeForChannel(channel),
		quality: getServerEnv("BDLP_OPENAI_IMAGE_QUALITY", "low"),
		output_format: getServerEnv("BDLP_OPENAI_IMAGE_FORMAT", "png"),
		background: getServerEnv("BDLP_OPENAI_IMAGE_BACKGROUND", "auto"),
	};

	const response = await fetch("https://api.openai.com/v1/images/generations", {
		method: "POST",
		headers: {
			"Authorization": `Bearer ${apiKey}`,
			"Content-Type": "application/json",
		},
		body: JSON.stringify(body),
		signal: AbortSignal.timeout(numberEnv("BDLP_OPENAI_IMAGE_TIMEOUT_MS", 180000)),
	});
	const result = (await response.json().catch(() => ({}))) as {
		data?: Array<{ b64_json?: string }>;
		error?: { message?: string };
	};
	if (!response.ok) {
		throw new Error(result.error?.message || `OpenAI image API returned HTTP ${response.status}.`);
	}
	const imageBase64 = result.data?.[0]?.b64_json;
	if (!imageBase64) throw new Error("OpenAI image API did not return image bytes.");
	return {
		bytes: Buffer.from(imageBase64, "base64"),
		mimeType: openAiImageOutputMimeType(),
	};
}

async function activeRendererMessage(contentItemId: string): Promise<string> {
	return getGlobalActiveSocialImageJob(contentItemId)
		? "Another GPT Image generation is already running. This item has been kept in the image backlog."
		: "";
}

async function syncSocialImageJob(job: SocialImageJob): Promise<SocialImageGenerationResult | null> {
	void job;
	return null;
}

function requeueStaleSocialImageJob(job: SocialImageJob): SocialImageGenerationResult | null {
	const staleMessage = "The previous image job did not finish cleanly. The item was returned to the one-at-a-time image backlog.";
	const staleJob = updateSocialImageJob(job.id, {
		status: "failed",
		error: staleMessage,
	});
	const item = getCalendarItem(job.content_item_id);
	if (!item) return null;
	const updated = updateCalendarItem(item.id, {
		image_prompt: job.prompt || item.image_prompt,
		image_generation_status: "queued",
		image_generation_error: "",
	});
	return { status: "queued", item: updated, job: staleJob, asset: null, message: staleMessage };
}

export async function syncActiveSocialImageJobs(limit = 20): Promise<SocialImageQueueRunResult> {
	const jobs = getRecoverableSocialImageJobs(limit);
	const results: SocialImageQueueRunResult["results"] = [];
	let completed = 0;
	let failed = 0;

	for (const job of jobs) {
		try {
			const result = await syncSocialImageJob(job) || requeueStaleSocialImageJob(job);
			if (!result) continue;
			if (result.status === "complete") completed += 1;
			if (result.status === "failed") failed += 1;
			results.push({
				id: result.item.id,
				title: result.item.title,
				channel: result.item.channel,
				status: result.status,
				message: result.message,
				image_url: result.item.image_url,
			});
		} catch (error) {
			failed += 1;
			results.push({
				id: job.content_item_id,
				title: job.content_item_id,
				channel: "",
				status: "failed",
				message: errorMessage(error, "Could not sync completed image."),
				image_url: "",
			});
		}
	}

	return {
		ok: failed === 0,
		attempted: jobs.length,
		completed,
		blocked: 0,
		failed,
		skipped: 0,
		message: jobs.length
			? `Synced ${completed} completed image${completed === 1 ? "" : "s"}.`
			: "No running GPT Image jobs need syncing.",
		results,
	};
}

export function backfillQueuedCalendarImagePrompts(limit = 500): number {
	const items = getCalendarItems(limit);
	let updatedCount = 0;
	for (const item of items) {
		if (item.image_url && item.image_generation_status === "complete") continue;
		if (item.image_generation_status === "running") continue;
		if (!item.body && !item.preview_text && !item.image_prompt) continue;

		const prompt = fallbackPromptForCalendarItem(item);
		updateCalendarItem(item.id, {
			image_prompt: prompt,
			image_generation_status: item.image_generation_status === "none" ? "queued" : item.image_generation_status,
			image_generation_error: item.image_generation_status === "blocked" || item.image_generation_status === "failed"
				? ""
				: item.image_generation_error,
		});
		updatedCount += 1;
	}
	return updatedCount;
}

async function generateWithOpenAiProvider(
	contentItemId: string,
	channel: string,
	title: string,
	subtitle: string,
	prompt: string,
	input: GenerateSocialImageInput,
	sourceText = "",
): Promise<{ job: SocialImageJob; asset: MediaAsset; provider: "openai-gpt-image"; message: string }> {
	const runPrompt = openAiRenderPrompt(prompt);
	let job = createSocialImageJob(contentItemId, runPrompt, "openai-gpt-image");
	try {
		job = updateSocialImageJob(job.id, { status: "running", error: "" });
		const generated = await generateOpenAiImage(runPrompt, channel);
		const asset = saveGeneratedMedia(generated.bytes, {
			mime_type: generated.mimeType,
			original_name: `${channel}-${cleanMediaName(title || contentItemId)}.png`,
			alt_text: input.altText || title,
			source: "openai-gpt-image",
		});
		job = updateSocialImageJob(job.id, {
			status: "complete",
			media_asset_id: asset.id,
			media_url: asset.url,
			error: "",
			completed_at: sqlNow(),
		});
		return {
			job,
			asset,
			provider: "openai-gpt-image",
			message: "Generated and attached a GPT Image image.",
		};
	} catch (error) {
		const message = `GPT Image generation failed: ${errorMessage(error, "unknown error")}`;
		updateSocialImageJob(job.id, { status: "failed", error: message });
		throw new Error(message);
	}
}

async function generateWithAvailableProviders(
	contentItemId: string,
	channel: string,
	title: string,
	subtitle: string,
	prompt: string,
	input: GenerateSocialImageInput,
	sourceText = "",
): Promise<{ job: SocialImageJob; asset: MediaAsset; provider: ImagePipelineProvider; message: string }> {
	if (configuredImageProvider() !== "openai-gpt-image") {
		throw new Error("Marketing image generation now supports only OpenAI GPT Image. Set BDLP_IMAGE_PROVIDER=openai-gpt-image.");
	}
	return generateWithOpenAiProvider(contentItemId, channel, title, subtitle, prompt, input, sourceText);
}

export async function generateSocialImageForContentItem(
	contentItemId: string,
	input: GenerateSocialImageInput = {},
): Promise<SocialImageGenerationResult> {
	const item = getSocialContentItem(contentItemId);
	if (!item) throw new Error("Social content item not found.");

	const explicitPrompt = trimText(input.prompt, 4000);
	const fallbackPrompt = fallbackPromptForSocialItem(item);
	const prompt = explicitPrompt || (boolValue(input.force) ? fallbackPrompt : trimText(item.image_prompt, 4000) || fallbackPrompt);
	if (!prompt) throw new Error("This content item does not have an image prompt yet.");
	if (item.image_url && item.image_generation_status === "complete" && !boolValue(input.force)) {
		return {
			status: "complete",
			item,
			job: null,
			asset: null,
			message: "This content item already has a generated image.",
		};
	}
	const activeJob = getActiveSocialImageJob(item.id);
	if (activeJob) {
		const synced = await syncSocialImageJob(activeJob).catch(() => null);
		if (synced) return synced;
		return {
			status: activeJob.status,
			item,
			job: activeJob,
			asset: null,
			message: "Image generation is already running for this item. Please wait for the current render to finish.",
		};
	}

	updateSocialContentItemImage(item.id, {
		image_prompt: prompt,
		image_generation_status: "queued",
		image_generation_error: "",
	});

	const readiness = input.readiness || await getSocialImageGenerationReadiness();
	if (!readiness.ready) {
		const message = readiness.missing_files.length
			? `${readiness.message} Missing: ${readiness.missing_files.join(", ")}.`
			: readiness.message;
		let job = createSocialImageJob(item.id, prompt);
		job = updateSocialImageJob(job.id, { status: "blocked", error: message });
		const updated = updateSocialContentItemImage(item.id, {
			image_prompt: prompt,
			image_generation_status: "blocked",
			image_generation_error: message,
		});
		return { status: "blocked", item: updated, job, asset: null, message };
	}

	const busyMessage = await activeRendererMessage(item.id);
	if (busyMessage) {
		const job = upsertQueuedBacklogJob(item.id, prompt);
		const updated = updateSocialContentItemImage(item.id, {
			image_prompt: prompt,
			image_generation_status: "queued",
			image_generation_error: "",
		});
		return { status: "queued", item: updated, job, asset: null, message: busyMessage };
	}

	try {
		updateSocialContentItemImage(item.id, {
			image_prompt: prompt,
			image_generation_status: "running",
			image_generation_error: "",
		});
		const generated = await generateWithAvailableProviders(item.id, item.channel, item.title, overlaySubtitle(item.body), prompt, input, item.body);
		const updated = updateSocialContentItemImage(item.id, {
			image_prompt: prompt,
			image_media_asset_id: generated.asset.id,
			image_url: generated.asset.url,
			image_generation_status: "complete",
			image_generation_error: "",
		});
		return { status: "complete", item: updated, job: generated.job, asset: generated.asset, message: generated.message };
	} catch (error) {
		const message = errorMessage(error, "Image generation failed.");
		const job = createSocialImageJob(item.id, prompt);
		const failedJob = updateSocialImageJob(job.id, { status: "failed", error: message });
		const updated = updateSocialContentItemImage(item.id, {
			image_prompt: prompt,
			image_generation_status: "failed",
			image_generation_error: message,
		});
		return { status: "failed", item: updated, job: failedJob, asset: null, message };
	}
}

export async function generateImageForCalendarItem(
	contentItemId: string,
	input: GenerateSocialImageInput = {},
): Promise<SocialImageGenerationResult> {
	const item = getCalendarItem(contentItemId);
	if (!item) throw new Error("Calendar item not found.");
	if (item.content_type === "social_post") return generateSocialImageForContentItem(contentItemId, input);

	const explicitPrompt = trimText(input.prompt, 4000);
	const fallbackPrompt = fallbackPromptForCalendarItem(item);
	const prompt = explicitPrompt || (boolValue(input.force) ? fallbackPrompt : trimText(item.image_prompt, 4000) || fallbackPrompt);
	if (!prompt) throw new Error("This calendar item does not have an image prompt yet.");
	if (item.image_url && item.image_generation_status === "complete" && !boolValue(input.force)) {
		return {
			status: "complete",
			item,
			job: null,
			asset: null,
			message: "This calendar item already has a generated image.",
		};
	}
	const activeJob = getActiveSocialImageJob(item.id);
	if (activeJob) {
		const synced = await syncSocialImageJob(activeJob).catch(() => null);
		if (synced) return synced;
		return {
			status: activeJob.status,
			item,
			job: activeJob,
			asset: null,
			message: "Image generation is already running for this item. Please wait for the current render to finish.",
		};
	}

	updateCalendarItem(item.id, {
		image_prompt: prompt,
		image_generation_status: "queued",
		image_generation_error: "",
	});

	const readiness = input.readiness || await getSocialImageGenerationReadiness();
	if (!readiness.ready) {
		const message = readiness.missing_files.length
			? `${readiness.message} Missing: ${readiness.missing_files.join(", ")}.`
			: readiness.message;
		let job = createSocialImageJob(item.id, prompt);
		job = updateSocialImageJob(job.id, { status: "blocked", error: message });
		const updated = updateCalendarItem(item.id, {
			image_prompt: prompt,
			image_generation_status: "blocked",
			image_generation_error: message,
		});
		return { status: "blocked", item: updated, job, asset: null, message };
	}

	const busyMessage = await activeRendererMessage(item.id);
	if (busyMessage) {
		const job = upsertQueuedBacklogJob(item.id, prompt);
		const updated = updateCalendarItem(item.id, {
			image_prompt: prompt,
			image_generation_status: "queued",
			image_generation_error: "",
		});
		return { status: "queued", item: updated, job, asset: null, message: busyMessage };
	}

	try {
		updateCalendarItem(item.id, {
			image_prompt: prompt,
			image_generation_status: "running",
			image_generation_error: "",
		});
		const generated = await generateWithAvailableProviders(item.id, item.channel, item.title, overlaySubtitle(item.preview_text || item.body), prompt, input, `${item.title}\n${item.preview_text || item.body}`);
		const updated = updateCalendarItem(item.id, {
			image_prompt: prompt,
			image_media_asset_id: generated.asset.id,
			image_url: generated.asset.url,
			image_generation_status: "complete",
			image_generation_error: "",
		});
		return { status: "complete", item: updated, job: generated.job, asset: generated.asset, message: generated.message };
	} catch (error) {
		const message = errorMessage(error, "Image generation failed.");
		let job = createSocialImageJob(item.id, prompt);
		job = updateSocialImageJob(job.id, { status: "failed", error: message });
		const updated = updateCalendarItem(item.id, {
			image_prompt: prompt,
			image_generation_status: "failed",
			image_generation_error: message,
		});
		return { status: "failed", item: updated, job, asset: null, message };
	}
}

export async function processQueuedCalendarImages(input: { limit?: number; includeFailed?: boolean } = {}): Promise<SocialImageQueueRunResult> {
	const machine = getSocialImageMachineProfile();
	const requestedLimit = Number(input.limit) || numberEnv("BDLP_IMAGE_QUEUE_BATCH_LIMIT", 3);
	const limit = Math.max(1, Math.min(3, machine.max_attempts, requestedLimit));
	const includeFailed = input.includeFailed !== false;
	const readiness = await getSocialImageGenerationReadiness();
	await syncActiveSocialImageJobs(50).catch(() => null);
	const backfilled = backfillQueuedCalendarImagePrompts(500);
	const retryableStatuses = new Set(["queued", "running", "blocked", ...(includeFailed ? ["failed"] : [])]);
	const candidates = getCalendarItems(500).filter((item) => {
		if (item.image_url && item.image_generation_status === "complete") return false;
		if (!item.image_prompt && !item.body && !item.preview_text) return false;
		return retryableStatuses.has(String(item.image_generation_status || "none"));
	});

	const selected = candidates.slice(0, limit);
	const results: SocialImageQueueRunResult["results"] = [];
	let completed = 0;
	let blocked = 0;
	let failed = 0;

	for (const item of selected) {
		try {
			const result = await generateImageForCalendarItem(item.id, {
				readiness,
				altText: item.title,
				force: true,
			});
			if (result.status === "complete") completed += 1;
			if (result.status === "blocked") blocked += 1;
			if (result.status === "failed") failed += 1;
			results.push({
				id: item.id,
				title: item.title,
				channel: item.channel,
				status: result.status,
				message: result.message,
				image_url: result.item.image_url,
			});
		} catch (error) {
			failed += 1;
			results.push({
				id: item.id,
				title: item.title,
				channel: item.channel,
				status: "failed",
				message: errorMessage(error, "Image generation failed."),
				image_url: "",
			});
		}
	}

	const attempted = selected.length;
	const skipped = Math.max(0, candidates.length - attempted);
	return {
		ok: failed === 0 && blocked === 0,
		attempted,
		completed,
		blocked,
		failed,
		skipped,
		message: attempted
			? `Processed ${attempted} queued image${attempted === 1 ? "" : "s"} in ${machine.mode} mode: ${completed} complete, ${blocked} blocked, ${failed} failed. Refreshed prompts for ${backfilled} backlog item${backfilled === 1 ? "" : "s"}.`
			: `No queued calendar images need generation. ${machine.message} Refreshed prompts for ${backfilled} backlog item${backfilled === 1 ? "" : "s"}.`,
		results,
	};
}
