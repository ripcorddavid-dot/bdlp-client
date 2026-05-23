import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getComfyUiHealth, getComfyUiUrl } from "./ai-video-stack";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import {
	getSocialContentItem,
	updateSocialContentItemImage,
	type SocialContentItem,
	type SocialImageGenerationStatus,
} from "./content-item-db";
import { getCalendarItem, getCalendarItems, updateCalendarItem, type ContentCalendarItem } from "./content-calendar-db";
import { getServerEnv } from "./env";
import { getMediaAsset, resolveMediaStoragePath, saveGeneratedMedia, type MediaAsset } from "./media-db";

type JsonRecord = Record<string, unknown>;

type SocialImageJobStatus = SocialImageGenerationStatus;
type RenderImageProvider = "comfyui-flux" | "comfyui-qwen";

type SocialImageJob = {
	id: string;
	content_item_id: string;
	provider: string;
	status: SocialImageJobStatus;
	prompt: string;
	comfyui_prompt_id: string;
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
	comfyui_url: string;
	available_providers?: RenderImageProvider[];
	optional_missing_files?: string[];
	repair_ready?: boolean;
	repair_missing_files?: string[];
	machine?: SocialImageMachineProfile;
	warnings?: string[];
};

export type SocialImageMachineProfile = {
	total_ram_gb: number;
	tier: "low" | "standard" | "workstation";
	mode: "home-safe" | "balanced" | "work-quality";
	max_attempts: number;
	allows_qwen: boolean;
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

type ComfyImageOutput = {
	filename: string;
	subfolder: string;
	type: string;
	url: string;
};

type ComfyQueueResponse = {
	queue_running?: unknown[];
	queue_pending?: unknown[];
};

type GenerateSocialImageInput = {
	prompt?: unknown;
	readiness?: SocialImageReadiness;
	altText?: unknown;
	force?: unknown;
	timeoutMs?: number;
};

type ImagePipelineContext = {
	contentItemId: string;
	channel: string;
	title: string;
	subtitle: string;
	altText: string;
	provider: RenderImageProvider;
	attempt: number;
	sourceText?: string;
};

type ImagePipelineResult = {
	bytes: Buffer;
	mimeType: string;
	qcSummary: string;
	qcPassed: boolean;
	usedOverlay: boolean;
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
			provider TEXT NOT NULL DEFAULT 'comfyui-flux',
			status TEXT NOT NULL DEFAULT 'queued',
			prompt TEXT NOT NULL DEFAULT '',
			comfyui_prompt_id TEXT NOT NULL DEFAULT '',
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
			allows_qwen: false,
			allows_repair_retry: false,
			message: `This PC has ${ram}GB RAM detected. Home-safe image mode is active: Flux only, one render attempt, no Qwen fallback, and no heavy repair retry.`,
		};
	}
	if (ram < 24) {
		return {
			total_ram_gb: ram,
			tier: "standard",
			mode: "balanced",
			max_attempts: 2,
			allows_qwen: false,
			allows_repair_retry: true,
			message: `This PC has ${ram}GB RAM detected. Balanced image mode is active: Flux renders are allowed, but Qwen is disabled because it needs a larger workstation.`,
		};
	}
	return {
		total_ram_gb: ram,
		tier: "workstation",
		mode: "work-quality",
		max_attempts: 3,
		allows_qwen: true,
		allows_repair_retry: true,
		message: `This PC has ${ram}GB RAM detected. Work-quality image mode is active: Flux, Qwen fallback, and repair retries can run.`,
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

function imagePipelineEnabled(): boolean {
	return boolEnv("BDLP_IMAGE_PIPELINE", true);
}

function imageTextOverlayEnabled(): boolean {
	return boolEnv("BDLP_IMAGE_TEXT_OVERLAY", true);
}

function imageLogoOverlayEnabled(): boolean {
	return boolEnv("BDLP_IMAGE_LOGO_OVERLAY", true);
}

function imagePipelineAttempts(): number {
	const configured = Math.max(1, Math.min(3, numberEnv("BDLP_IMAGE_PIPELINE_ATTEMPTS", 3)));
	return Math.min(configured, getSocialImageMachineProfile().max_attempts);
}

function semanticRepairRetryEnabled(): boolean {
	return boolEnv("BDLP_IMAGE_REPAIR_SEMANTIC_RETRY", true) && getSocialImageMachineProfile().allows_repair_retry;
}

function imagePipelinePythonPath(): string {
	return getServerEnv("BDLP_IMAGE_COMPOSITOR_PY") || path.join(process.cwd(), "ai-video-worker", ".venv", "Scripts", "python.exe");
}

function imagePipelineScriptPath(): string {
	return path.join(process.cwd(), "tools", "compose-social-image.py");
}

function businessLogoPath(): string {
	if (!imageLogoOverlayEnabled()) return "";
	const profile = getBusinessProfile();
	const logoId = String(profile.logo_dark_id || profile.logo_light_id || "").trim();
	if (!logoId) return "";
	const asset = getMediaAsset(logoId);
	if (!asset || !/^image\/(png|jpeg|webp|gif)$/i.test(asset.mime_type)) return "";
	const storagePath = resolveMediaStoragePath(asset);
	return existsSync(storagePath) ? storagePath : "";
}

function pipelinePrompt(prompt: string, context: ImagePipelineContext): string {
	const overlayCue = imageTextOverlayEnabled()
		? "This image will receive real readable text later as a software overlay; the generated image itself must contain no visible words, signs, labels, numbers, logos, UI, documents, posters, books, or typography."
		: "The generated image itself must contain no fake or broken text.";
	const attemptCue = context.attempt <= 1
		? ""
		: context.attempt === 2
			? "Repair retry: simplify the scene. If people are shown, use only one person, crop above the waist or keep hands out of frame, no hands near the camera, no screens, no paper, no signs, no labels, and more clean negative space."
			: "Final repair retry: avoid people entirely. Use an object-led or environment-led editorial scene with no hands, no faces, no screens, no documents, no signs, no labels, and a very clean composition for real software text overlay.";
	return [
		prompt,
		overlayCue,
		"Use a realistic editorial photo style with a clean empty area suitable for a campaign title overlay.",
		"Prefer natural scenes that do not depend on close-up hands, complex fingers, readable screens, or printed materials.",
		attemptCue,
	].filter(Boolean).join("\n\n");
}

function semanticRepairRisk(value: string): string {
	const text = value.toLowerCase();
	if (/\b(screen|dashboard|ui|interface|website screenshot|app screenshot|document|paper|form|chart|graph|diagram|poster|sign|label|logo|headline|typography|text overlay)\b/.test(text)) {
		return "text-or-screen-sensitive source";
	}
	if (/\b(hand|hands|finger|fingers|holding|typing|writing|pointing|phone in hand|keyboard)\b/.test(text)) {
		return "hand-sensitive source";
	}
	return "";
}

function qcSummaryFromResult(value: unknown): string {
	const result = value as {
		raw_qc?: { passed?: boolean; score?: number; issues?: string[] };
		final_qc?: { passed?: boolean; score?: number; issues?: string[] };
		width?: number;
		height?: number;
	};
	const rawIssues = Array.isArray(result.raw_qc?.issues) ? result.raw_qc.issues : [];
	const finalIssues = Array.isArray(result.final_qc?.issues) ? result.final_qc.issues : [];
	const issues = [...new Set([...rawIssues, ...finalIssues])];
	const score = Number(result.final_qc?.score ?? result.raw_qc?.score ?? 0);
	const size = result.width && result.height ? `${result.width}x${result.height}` : "final image";
	return issues.length
		? `Pipeline QC ${Math.round(score)}/100 (${size}); warnings: ${issues.join(", ")}.`
		: `Pipeline QC ${Math.round(score || 100)}/100 (${size}); text overlay applied outside the AI image.`;
}

function runImagePipeline(bytes: Buffer, context: ImagePipelineContext, rawMimeType = "image/png"): ImagePipelineResult {
	if (!imagePipelineEnabled()) {
		return {
			bytes,
			mimeType: rawMimeType,
			qcSummary: "Image pipeline disabled; raw AI image attached.",
			qcPassed: true,
			usedOverlay: false,
		};
	}

	const pythonPath = imagePipelinePythonPath();
	const scriptPath = imagePipelineScriptPath();
	if (!existsSync(pythonPath) || !existsSync(scriptPath)) {
		return {
			bytes,
			mimeType: rawMimeType,
			qcSummary: "Image pipeline compositor is not available; raw AI image attached.",
			qcPassed: true,
			usedOverlay: false,
		};
	}

	const tempDir = mkdtempSync(path.join(os.tmpdir(), "bdlp-image-"));
	try {
		const sourcePath = path.join(tempDir, "source.png");
		const outputPath = path.join(tempDir, "final.png");
		writeFileSync(sourcePath, bytes);
		const profile = getBusinessProfile();
		const payload = {
			source_path: sourcePath,
			output_path: outputPath,
			channel: context.channel,
			title: context.title,
			subtitle: context.subtitle,
			brand: profile.business_name || "",
			overlay: imageTextOverlayEnabled(),
			logo_path: businessLogoPath(),
		};
		const stdout = execFileSync(pythonPath, [scriptPath], {
			input: JSON.stringify(payload),
			encoding: "utf8",
			timeout: numberEnv("BDLP_IMAGE_PIPELINE_TIMEOUT_MS", 120000),
			windowsHide: true,
		});
		const result = JSON.parse(stdout || "{}") as { raw_qc?: { passed?: boolean }; final_qc?: { passed?: boolean } };
		const finalBytes = readFileSync(outputPath);
		const qcPassed = Boolean(result.raw_qc?.passed && result.final_qc?.passed);
		return {
			bytes: finalBytes,
			mimeType: "image/png",
			qcSummary: qcSummaryFromResult(result),
			qcPassed,
			usedOverlay: imageTextOverlayEnabled(),
		};
	} finally {
		rmSync(tempDir, { recursive: true, force: true });
	}
}

function safeRunImagePipeline(bytes: Buffer, context: ImagePipelineContext, rawMimeType: string): ImagePipelineResult {
	try {
		return runImagePipeline(bytes, context, rawMimeType);
	} catch (error) {
		return {
			bytes,
			mimeType: rawMimeType,
			qcSummary: `Image pipeline compositor failed; raw AI image attached. ${errorMessage(error, "Unknown compositor error.")}`,
			qcPassed: true,
			usedOverlay: false,
		};
	}
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

function errorMessage(error: unknown, fallback: string): string {
	return error instanceof Error ? error.message : fallback;
}

function comfyUiRoot(): string {
	return getServerEnv("BDLP_COMFYUI_PATH") || path.join(process.cwd(), "ai-video-worker", "ComfyUI-master");
}

function modelRoot(): string {
	return path.join(comfyUiRoot(), "models");
}

function existingModelPath(fileName: string, folders: string[]): string {
	const cleanName = trimText(fileName, 240);
	if (!cleanName) return "";
	if (path.isAbsolute(cleanName) && existsSync(cleanName)) return cleanName;

	for (const folder of folders) {
		const candidate = path.join(modelRoot(), folder, cleanName);
		if (existsSync(candidate)) return candidate;
	}

	return "";
}

function fluxModelReadiness(): { ready: boolean; missing: string[] } {
	const modelName = getServerEnv("BDLP_FLUX_MODEL", "flux1-dev.safetensors");
	const clipL = getServerEnv("BDLP_FLUX_CLIP_L", "clip_l.safetensors");
	const t5 = getServerEnv("BDLP_FLUX_T5", "t5xxl_fp16.safetensors");
	const vae = getServerEnv("BDLP_FLUX_VAE", "ae.safetensors");
	const required = [
		{
			label: `Flux model ${modelName}`,
			found: existingModelPath(modelName, ["diffusion_models", "unet", "checkpoints"]),
		},
		{ label: `CLIP-L ${clipL}`, found: existingModelPath(clipL, ["clip", "text_encoders"]) },
		{ label: `T5 text encoder ${t5}`, found: existingModelPath(t5, ["text_encoders", "clip"]) },
		{ label: `Flux VAE ${vae}`, found: existingModelPath(vae, ["vae"]) },
	];
	const missing = required.filter((entry) => !entry.found).map((entry) => entry.label);
	return { ready: missing.length === 0, missing };
}

function qwenModelReadiness(): { ready: boolean; missing: string[] } {
	const modelName = getServerEnv("BDLP_QWEN_MODEL", "qwen_image_2512_fp8_e4m3fn.safetensors");
	const clip = getServerEnv("BDLP_QWEN_CLIP", "qwen_2.5_vl_7b_fp8_scaled.safetensors");
	const vae = getServerEnv("BDLP_QWEN_VAE", "qwen_image_vae.safetensors");
	const required = [
		{
			label: `Qwen model ${modelName}`,
			found: existingModelPath(modelName, ["diffusion_models", "unet", "checkpoints"]),
		},
		{ label: `Qwen text encoder ${clip}`, found: existingModelPath(clip, ["text_encoders", "clip"]) },
		{ label: `Qwen VAE ${vae}`, found: existingModelPath(vae, ["vae"]) },
	];
	const missing = required.filter((entry) => !entry.found).map((entry) => entry.label);
	return { ready: missing.length === 0, missing };
}

function configuredImageProvider(): string {
	const provider = getServerEnv("BDLP_IMAGE_PROVIDER", "comfyui-auto").trim();
	return provider || "comfyui-auto";
}

function modelAvailableImageProviders(): RenderImageProvider[] {
	const providers: RenderImageProvider[] = [];
	if (fluxModelReadiness().ready) providers.push("comfyui-flux");
	if (qwenModelReadiness().ready) providers.push("comfyui-qwen");
	return providers;
}

function availableImageProviders(): RenderImageProvider[] {
	const machine = getSocialImageMachineProfile();
	return modelAvailableImageProviders().filter((provider) => provider !== "comfyui-qwen" || machine.allows_qwen);
}

function imageMachineWarnings(provider = configuredImageProvider()): string[] {
	const machine = getSocialImageMachineProfile();
	const warnings: string[] = [];
	if (machine.tier !== "workstation") {
		warnings.push(machine.message);
	}
	if (provider === "comfyui-auto" && modelAvailableImageProviders().includes("comfyui-qwen") && !machine.allows_qwen) {
		warnings.push("Qwen is installed, but it is disabled on this PC to prevent long hangs or memory crashes. Move this project to the 32GB work PC for Qwen fallback.");
	}
	return [...new Set(warnings)];
}

function imageMachineBlockMessage(provider = configuredImageProvider()): string {
	const machine = getSocialImageMachineProfile();
	if (provider === "comfyui-qwen" && !machine.allows_qwen) {
		return `${machine.message} Qwen image generation is blocked on this machine. Change BDLP_IMAGE_PROVIDER to comfyui-auto or comfyui-flux while working from home.`;
	}
	return "";
}

function fluxRepairReadiness(): { ready: boolean; missing: string[] } {
	const fill = getServerEnv("BDLP_FLUX_FILL_MODEL", "flux1-fill-dev.safetensors");
	const controlnet = getServerEnv("BDLP_FLUX_CONTROLNET_MODEL", "FLUX.1-dev-ControlNet-Union-Pro-2.0.safetensors");
	const required = [
		{
			label: `Flux Fill repair model ${fill}`,
			found: existingModelPath(fill, ["diffusion_models", "unet", "checkpoints"]),
		},
		{
			label: `Flux ControlNet model ${controlnet}`,
			found: existingModelPath(controlnet, ["controlnet"]),
		},
		{
			label: "ComfyUI Advanced ControlNet nodes",
			found: existsSync(path.join(comfyUiRoot(), "custom_nodes", "ComfyUI-Advanced-ControlNet")),
		},
		{
			label: "ComfyUI ControlNet auxiliary preprocessors",
			found: existsSync(path.join(comfyUiRoot(), "custom_nodes", "comfyui_controlnet_aux")),
		},
	];
	const missing = required.filter((entry) => !entry.found).map((entry) => entry.label);
	return { ready: missing.length === 0, missing };
}

export async function getSocialImageGenerationReadiness(): Promise<SocialImageReadiness> {
	const provider = configuredImageProvider();
	const enabled = boolEnv("BDLP_GENERATE_SOCIAL_IMAGES", true);
	const comfyuiUrl = getComfyUiUrl();
	const repair = fluxRepairReadiness();
	const machine = getSocialImageMachineProfile();
	const warnings = imageMachineWarnings(provider);

	if (!enabled) {
		return {
			enabled,
			provider,
			ready: false,
			message: "Social image generation is disabled with BDLP_GENERATE_SOCIAL_IMAGES.",
			missing_files: [],
			comfyui_url: comfyuiUrl,
			repair_ready: repair.ready,
			repair_missing_files: repair.missing,
			machine,
			warnings,
		};
	}

	if (!["comfyui-auto", "comfyui-flux", "comfyui-qwen"].includes(provider)) {
		return {
			enabled,
			provider,
			ready: false,
			message: `Image provider ${provider} is not implemented in Astro yet. Use comfyui-auto, comfyui-flux, or comfyui-qwen.`,
			missing_files: [],
			comfyui_url: comfyuiUrl,
			repair_ready: repair.ready,
			repair_missing_files: repair.missing,
			machine,
			warnings,
		};
	}

	const machineBlockMessage = imageMachineBlockMessage(provider);
	if (machineBlockMessage) {
		return {
			enabled,
			provider,
			ready: false,
			message: machineBlockMessage,
			missing_files: [],
			comfyui_url: comfyuiUrl,
			available_providers: availableImageProviders(),
			repair_ready: repair.ready,
			repair_missing_files: repair.missing,
			machine,
			warnings,
		};
	}

	const flux = fluxModelReadiness();
	const qwen = qwenModelReadiness();
	const available = availableImageProviders();
	const requiredMissing = provider === "comfyui-flux"
		? flux.missing
		: provider === "comfyui-qwen"
			? qwen.missing
			: [...flux.missing, ...qwen.missing];

	if ((provider === "comfyui-flux" && !flux.ready) || (provider === "comfyui-qwen" && !qwen.ready) || (provider === "comfyui-auto" && available.length === 0)) {
		return {
			enabled,
			provider,
			ready: false,
			message: provider === "comfyui-qwen"
				? "Qwen image generation is configured, but required model weights are missing from ComfyUI."
				: provider === "comfyui-flux"
					? "Flux image generation is configured, but required model weights are missing from ComfyUI."
					: "No local ComfyUI image provider has all required model weights installed.",
			missing_files: requiredMissing,
			comfyui_url: comfyuiUrl,
			available_providers: available,
			repair_ready: repair.ready,
			repair_missing_files: repair.missing,
			machine,
			warnings,
		};
	}

	const health = await getComfyUiHealth();
	const optionalMissing = provider === "comfyui-auto"
		? (qwen.ready ? flux.missing : qwen.missing)
		: [];
	return {
		enabled,
		provider,
		ready: health.ok,
		message: health.ok
			? provider === "comfyui-auto"
				? `ComfyUI is ready. Available image provider${available.length === 1 ? "" : "s"}: ${available.join(", ")}.`
				: `ComfyUI and ${provider === "comfyui-qwen" ? "Qwen" : "Flux"} model files are ready.`
			: `ComfyUI is not reachable: ${health.message}`,
		missing_files: [],
		comfyui_url: comfyuiUrl,
		available_providers: available,
		optional_missing_files: optionalMissing,
		repair_ready: repair.ready,
		repair_missing_files: repair.missing,
		machine,
		warnings,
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
					OR (status = 'queued' AND comfyui_prompt_id != '')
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
					OR (status = 'queued' AND comfyui_prompt_id != '')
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
				AND comfyui_prompt_id = ''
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
				AND comfyui_prompt_id != ''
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
		comfyui_prompt_id: trimText(input.comfyui_prompt_id ?? existing.comfyui_prompt_id, 180),
		media_asset_id: trimText(input.media_asset_id ?? existing.media_asset_id, 80),
		media_url: trimText(input.media_url ?? existing.media_url, 1000),
		error: trimText(input.error ?? existing.error, 1000),
		completed_at: trimText(input.completed_at ?? existing.completed_at, 40),
	};

	openSocialImageDb()
		.prepare(`
			UPDATE social_image_jobs
			SET provider = ?, status = ?, prompt = ?, comfyui_prompt_id = ?, media_asset_id = ?, media_url = ?, error = ?,
				completed_at = ?, updated_at = CURRENT_TIMESTAMP
			WHERE id = ?
		`)
		.run(next.provider, next.status, next.prompt, next.comfyui_prompt_id, next.media_asset_id, next.media_url, next.error, next.completed_at, id);

	const row = openSocialImageDb().prepare("SELECT * FROM social_image_jobs WHERE id = ?").get(id) as SocialImageJob | undefined;
	if (!row) throw new Error("Social image job disappeared after update.");
	return jobFromRow(row);
}

function sqlNow(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function buildFluxComfyPrompt(prompt: string, contentItemId: string): JsonRecord {
	const width = numberEnv("BDLP_FLUX_WIDTH", 1024);
	const height = numberEnv("BDLP_FLUX_HEIGHT", 1024);
	const steps = numberEnv("BDLP_FLUX_STEPS", 24);
	const guidance = numberEnv("BDLP_FLUX_GUIDANCE", 3.5);
	const seed = numberEnv("BDLP_FLUX_SEED", Math.floor(Math.random() * 999999999999));
	const modelName = getServerEnv("BDLP_FLUX_MODEL", "flux1-dev.safetensors");
	const clipL = getServerEnv("BDLP_FLUX_CLIP_L", "clip_l.safetensors");
	const t5 = getServerEnv("BDLP_FLUX_T5", "t5xxl_fp16.safetensors");
	const vae = getServerEnv("BDLP_FLUX_VAE", "ae.safetensors");
	const prefix = `bdlp-social/${contentItemId.slice(0, 12) || "post"}`;
	const promptText = `${prompt}\n\nStrict image quality rules: ${imageSafetyRules()}`;
	const negativePrompt = strictNegativePrompt(getServerEnv(
		"BDLP_FLUX_NEGATIVE_PROMPT",
		"readable text, fake text, letters, words, typography, chart, graph, document, computer screen, user interface, logo, watermark, signature, distorted hands, distorted faces, low quality, cluttered composition",
	));

	return {
		"1": { class_type: "UNETLoader", inputs: { unet_name: modelName, weight_dtype: "default" } },
		"2": { class_type: "DualCLIPLoader", inputs: { clip_name1: clipL, clip_name2: t5, type: "flux", device: "default" } },
		"3": { class_type: "VAELoader", inputs: { vae_name: vae } },
		"4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: promptText } },
		"5": { class_type: "FluxGuidance", inputs: { conditioning: ["4", 0], guidance } },
		"6": { class_type: "EmptySD3LatentImage", inputs: { width, height, batch_size: 1 } },
		"7": {
			class_type: "KSampler",
			inputs: {
				model: ["1", 0],
				seed,
				steps,
				cfg: 1,
				sampler_name: getServerEnv("BDLP_FLUX_SAMPLER", "euler"),
				scheduler: getServerEnv("BDLP_FLUX_SCHEDULER", "simple"),
				positive: ["5", 0],
				negative: ["10", 0],
				latent_image: ["6", 0],
				denoise: 1,
			},
		},
		"8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["3", 0] } },
		"9": { class_type: "SaveImage", inputs: { images: ["8", 0], filename_prefix: prefix } },
		"10": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: negativePrompt } },
	};
}

function buildQwenComfyPrompt(prompt: string, contentItemId: string): JsonRecord {
	const width = numberEnv("BDLP_QWEN_WIDTH", 1024);
	const height = numberEnv("BDLP_QWEN_HEIGHT", 1024);
	const steps = numberEnv("BDLP_QWEN_STEPS", 40);
	const cfg = numberEnv("BDLP_QWEN_CFG", 4);
	const shift = numberEnv("BDLP_QWEN_SHIFT", 3.1);
	const seed = numberEnv("BDLP_QWEN_SEED", Math.floor(Math.random() * 999999999999));
	const modelName = getServerEnv("BDLP_QWEN_MODEL", "qwen_image_2512_fp8_e4m3fn.safetensors");
	const clip = getServerEnv("BDLP_QWEN_CLIP", "qwen_2.5_vl_7b_fp8_scaled.safetensors");
	const vae = getServerEnv("BDLP_QWEN_VAE", "qwen_image_vae.safetensors");
	const prefix = `bdlp-social/${contentItemId.slice(0, 12) || "post"}-qwen`;
	const promptText = `${prompt}\n\nStrict image quality rules: professional campaign image, strong prompt adherence, coherent layout, natural materials, realistic hands and faces. ${imageSafetyRules()}`;
	const negativePrompt = strictNegativePrompt(getServerEnv(
		"BDLP_QWEN_NEGATIVE_PROMPT",
		"low resolution, low quality, distorted body, distorted fingers, oversaturated, waxy skin, face without detail, overly smooth, obvious AI look, messy composition, blurry text, distorted text",
	));

	return {
		"1": { class_type: "UNETLoader", inputs: { unet_name: modelName, weight_dtype: getServerEnv("BDLP_QWEN_WEIGHT_DTYPE", "default") } },
		"2": { class_type: "CLIPLoader", inputs: { clip_name: clip, type: "qwen_image", device: "default" } },
		"3": { class_type: "VAELoader", inputs: { vae_name: vae } },
		"4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: promptText } },
		"5": { class_type: "ModelSamplingAuraFlow", inputs: { model: ["1", 0], shift } },
		"6": { class_type: "EmptySD3LatentImage", inputs: { width, height, batch_size: 1 } },
		"7": {
			class_type: "KSampler",
			inputs: {
				model: ["5", 0],
				seed,
				steps,
				cfg,
				sampler_name: getServerEnv("BDLP_QWEN_SAMPLER", "euler"),
				scheduler: getServerEnv("BDLP_QWEN_SCHEDULER", "simple"),
				positive: ["4", 0],
				negative: ["10", 0],
				latent_image: ["6", 0],
				denoise: 1,
			},
		},
		"8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["3", 0] } },
		"9": { class_type: "SaveImage", inputs: { images: ["8", 0], filename_prefix: prefix } },
		"10": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: negativePrompt } },
	};
}

function buildComfyPrompt(provider: RenderImageProvider, prompt: string, contentItemId: string): JsonRecord {
	return provider === "comfyui-qwen" ? buildQwenComfyPrompt(prompt, contentItemId) : buildFluxComfyPrompt(prompt, contentItemId);
}

function promptLooksTextOrLayoutSensitive(prompt: string): boolean {
	return /\b(text|typography|poster|infographic|headline|title|label|logo|sign|flyer|brochure|layout|slide|chart|graph|diagram|dashboard|screen|ui)\b/i.test(prompt);
}

function providersForPrompt(prompt: string): RenderImageProvider[] {
	const configured = configuredImageProvider();
	const available = availableImageProviders();
	if (configured === "comfyui-flux") return available.includes("comfyui-flux") ? ["comfyui-flux"] : [];
	if (configured === "comfyui-qwen") return available.includes("comfyui-qwen") ? ["comfyui-qwen"] : [];

	const preferred: RenderImageProvider = promptLooksTextOrLayoutSensitive(prompt) && available.includes("comfyui-qwen")
		? "comfyui-qwen"
		: "comfyui-flux";
	return [preferred, ...available.filter((provider) => provider !== preferred)].filter((provider) => available.includes(provider));
}

function providerName(provider: RenderImageProvider): string {
	return provider === "comfyui-qwen" ? "Qwen" : "Flux";
}

async function queueComfyPrompt(prompt: JsonRecord): Promise<string> {
	const response = await fetch(`${getComfyUiUrl()}/prompt`, {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({
			client_id: "bdlp-astro-social-images",
			prompt,
		}),
		signal: AbortSignal.timeout(8000),
	});
	const result = (await response.json().catch(() => ({}))) as { prompt_id?: string; error?: string; node_errors?: unknown };
	if (!response.ok || !result.prompt_id) throw new Error(result.error || `ComfyUI returned HTTP ${response.status}.`);
	return result.prompt_id;
}

async function getComfyQueueState(): Promise<{ running: number; pending: number; busy: boolean }> {
	const response = await fetch(`${getComfyUiUrl()}/queue`, {
		signal: AbortSignal.timeout(5000),
	});
	if (!response.ok) throw new Error(`ComfyUI queue returned HTTP ${response.status}.`);
	const queue = (await response.json().catch(() => ({}))) as ComfyQueueResponse;
	const running = Array.isArray(queue.queue_running) ? queue.queue_running.length : 0;
	const pending = Array.isArray(queue.queue_pending) ? queue.queue_pending.length : 0;
	return { running, pending, busy: running + pending > 0 };
}

async function activeRendererMessage(contentItemId: string): Promise<string> {
	const activeJob = getGlobalActiveSocialImageJob(contentItemId);
	try {
		const queue = await getComfyQueueState();
		if (queue.busy) {
			return `ComfyUI is busy with ${queue.running} running and ${queue.pending} pending render${queue.running + queue.pending === 1 ? "" : "s"}. This item has been kept in the image backlog.`;
		}
		if (activeJob) {
			await syncSocialImageJob(activeJob).catch(() => null);
			requeueStaleSocialImageJob(activeJob);
			return "";
		}
	} catch {
		// Readiness checks report ComfyUI connection errors; do not duplicate that here.
	}
	if (activeJob) return "Another image is already rendering. This item has been kept in the image backlog.";
	return "";
}

function comfyHistoryError(entry: { status?: { status_str?: string; messages?: unknown } }): string {
	const status = String(entry.status?.status_str || "").toLowerCase();
	if (status !== "error") return "";
	const messages = Array.isArray(entry.status?.messages) ? entry.status.messages : [];
	const serialized = messages.map((message) => JSON.stringify(message)).join(" ");
	const match = /(?:exception_message|message)["':,\s]+([^"'}\]]+)/i.exec(serialized);
	return match?.[1] ? `ComfyUI render failed: ${match[1]}.` : "ComfyUI render failed.";
}

async function getComfyOutputs(promptId: string): Promise<{ complete: boolean; outputs: ComfyImageOutput[]; error: string }> {
	const response = await fetch(`${getComfyUiUrl()}/history/${encodeURIComponent(promptId)}`, {
		signal: AbortSignal.timeout(5000),
	});
	if (!response.ok) throw new Error(`ComfyUI history returned HTTP ${response.status}.`);
	const history = (await response.json().catch(() => ({}))) as Record<
		string,
		{ status?: { completed?: boolean; status_str?: string; messages?: unknown }; outputs?: Record<string, { images?: Array<{ filename: string; subfolder: string; type: string }> }> }
	>;
	const entry = history[promptId];
	if (!entry) return { complete: false, outputs: [], error: "" };

	const outputs = Object.values(entry.outputs || {})
		.flatMap((output) => (Array.isArray(output.images) ? output.images : []))
		.map((file) => ({
			filename: file.filename,
			subfolder: file.subfolder,
			type: file.type,
			url: `${getComfyUiUrl()}/view?filename=${encodeURIComponent(file.filename)}&subfolder=${encodeURIComponent(file.subfolder)}&type=${encodeURIComponent(file.type)}`,
		}));
	return { complete: Boolean(entry.status?.completed), outputs, error: comfyHistoryError(entry) };
}

async function waitForComfyImage(promptId: string, overrideTimeoutMs = 0): Promise<ComfyImageOutput> {
	const timeoutMs = overrideTimeoutMs > 0 ? overrideTimeoutMs : numberEnv("BDLP_IMAGE_GENERATION_TIMEOUT_MS", 420000);
	const pollMs = numberEnv("BDLP_IMAGE_GENERATION_POLL_MS", 2500);
	const started = Date.now();
	let lastPollError = "";

	while (Date.now() - started < timeoutMs) {
		try {
			const status = await getComfyOutputs(promptId);
			lastPollError = "";
			if (status.outputs[0]) return status.outputs[0];
			if (status.error) throw new Error(status.error);
			if (status.complete) break;
		} catch (error) {
			lastPollError = errorMessage(error, "Could not read ComfyUI render status.");
		}
		await sleep(pollMs);
	}

	try {
		const finalStatus = await getComfyOutputs(promptId);
		if (finalStatus.outputs[0]) return finalStatus.outputs[0];
		if (finalStatus.error) throw new Error(finalStatus.error);
	} catch (error) {
		lastPollError = errorMessage(error, lastPollError || "Could not read ComfyUI render status.");
	}

	const suffix = lastPollError ? ` Last ComfyUI status error: ${lastPollError}` : "";
	throw new Error(`ComfyUI finished without an image or timed out after ${Math.round(timeoutMs / 1000)} seconds.${suffix}`);
}

async function downloadComfyOutput(output: ComfyImageOutput): Promise<{ bytes: Buffer; mimeType: string }> {
	const attempts = Math.max(1, Math.min(4, numberEnv("BDLP_IMAGE_DOWNLOAD_ATTEMPTS", 3)));
	let lastError = "";
	for (let attempt = 1; attempt <= attempts; attempt += 1) {
		try {
			const response = await fetch(output.url, { signal: AbortSignal.timeout(numberEnv("BDLP_IMAGE_DOWNLOAD_TIMEOUT_MS", 30000)) });
			if (!response.ok) throw new Error(`HTTP ${response.status}`);
			const mimeType = response.headers.get("content-type")?.split(";")[0] || "image/png";
			const bytes = Buffer.from(await response.arrayBuffer());
			return { bytes, mimeType };
		} catch (error) {
			lastError = errorMessage(error, "download failed");
			if (attempt < attempts) await sleep(numberEnv("BDLP_IMAGE_DOWNLOAD_RETRY_MS", 1500) * attempt);
		}
	}
	throw new Error(`Could not download generated image from ComfyUI after ${attempts} attempts: ${lastError}`);
}

async function attachCompletedComfyJob(job: SocialImageJob, output: ComfyImageOutput): Promise<SocialImageGenerationResult> {
	const item = getCalendarItem(job.content_item_id);
	if (!item) {
		const failedJob = updateSocialImageJob(job.id, {
			status: "failed",
			error: "Calendar item for this image job no longer exists.",
		});
		throw new Error(failedJob.error);
	}

	const generated = await downloadComfyOutput(output);
	const pipeline = safeRunImagePipeline(generated.bytes, {
		contentItemId: item.id,
		channel: item.channel,
		title: item.title,
		subtitle: overlaySubtitle(item.preview_text || item.body),
		altText: item.title,
		provider: (job.provider === "comfyui-qwen" ? "comfyui-qwen" : "comfyui-flux"),
		attempt: 1,
	}, generated.mimeType);
	const asset = saveGeneratedMedia(pipeline.bytes, {
		mime_type: pipeline.mimeType,
		original_name: `${item.channel}-${cleanMediaName(item.title || item.id)}.png`,
		alt_text: item.title,
		source: `${job.provider || configuredImageProvider()}${pipeline.usedOverlay ? "+overlay" : "+raw"}`,
	});
	const completedJob = updateSocialImageJob(job.id, {
		status: "complete",
		media_asset_id: asset.id,
		media_url: asset.url,
		error: "",
		completed_at: sqlNow(),
	});
	const updated = updateCalendarItem(item.id, {
		image_prompt: job.prompt || item.image_prompt,
		image_media_asset_id: asset.id,
		image_url: asset.url,
		image_generation_status: "complete",
		image_generation_error: "",
	});

	return {
		status: "complete",
		item: updated,
		job: completedJob,
		asset,
		message: `Recovered and attached a completed ComfyUI image. ${pipeline.qcSummary}`,
	};
}

async function syncSocialImageJob(job: SocialImageJob): Promise<SocialImageGenerationResult | null> {
	if (!job.comfyui_prompt_id || job.media_url) return null;
	const status = await getComfyOutputs(job.comfyui_prompt_id);
	if (status.outputs[0]) return attachCompletedComfyJob(job, status.outputs[0]);
	if (status.error) {
		const failedJob = updateSocialImageJob(job.id, { status: "failed", error: status.error });
		const item = getCalendarItem(job.content_item_id);
		if (item) {
			const updated = updateCalendarItem(item.id, {
				image_generation_status: "failed",
				image_generation_error: status.error,
			});
			return { status: "failed", item: updated, job: failedJob, asset: null, message: status.error };
		}
		return null;
	}
	return null;
}

function requeueStaleSocialImageJob(job: SocialImageJob): SocialImageGenerationResult | null {
	const staleMessage = "ComfyUI restarted before this image output was captured. The item was returned to the one-at-a-time image backlog.";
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
	let queueBusy = true;
	try {
		queueBusy = (await getComfyQueueState()).busy;
	} catch {
		queueBusy = true;
	}
	let completed = 0;
	let failed = 0;

	for (const job of jobs) {
		try {
			const result = await syncSocialImageJob(job) || (!queueBusy ? requeueStaleSocialImageJob(job) : null);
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
				message: errorMessage(error, "Could not sync completed ComfyUI image."),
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
			? `Synced ${completed} completed image${completed === 1 ? "" : "s"} from ComfyUI.`
			: "No running ComfyUI image jobs need syncing.",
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

async function generateWithAvailableProviders(
	contentItemId: string,
	channel: string,
	title: string,
	subtitle: string,
	prompt: string,
	input: GenerateSocialImageInput,
	sourceText = "",
): Promise<{ job: SocialImageJob; asset: MediaAsset; provider: RenderImageProvider; message: string }> {
	const providers = providersForPrompt(prompt);
	if (!providers.length) throw new Error("No local image provider has all required model weights installed.");

	let lastMessage = "";
	let lastJob: SocialImageJob | null = null;
	const attempts = imagePipelineAttempts();
	for (const provider of providers) {
		for (let attempt = 1; attempt <= attempts; attempt += 1) {
			const runPrompt = pipelinePrompt(prompt, {
				contentItemId,
				channel,
				title,
				subtitle,
				altText: trimText(input.altText || title, 240),
				provider,
				attempt,
			});
			let job = createSocialImageJob(contentItemId, runPrompt, provider);
			lastJob = job;
			try {
				job = updateSocialImageJob(job.id, { provider, status: "running", error: "" });
				const comfyPromptId = await queueComfyPrompt(buildComfyPrompt(provider, runPrompt, contentItemId));
				job = updateSocialImageJob(job.id, { comfyui_prompt_id: comfyPromptId });
				const output = await waitForComfyImage(comfyPromptId, input.timeoutMs || 0);
				const generated = await downloadComfyOutput(output);
				const pipeline = safeRunImagePipeline(generated.bytes, {
					contentItemId,
					channel,
					title,
					subtitle,
					altText: trimText(input.altText || title, 240),
					provider,
					attempt,
					sourceText,
				}, generated.mimeType);
				const semanticRisk = semanticRepairRisk(sourceText);
				if (semanticRepairRetryEnabled() && semanticRisk && attempt === 1 && attempt < attempts) {
					lastMessage = `${providerName(provider)} semantic repair retry requested: ${semanticRisk}.`;
					lastJob = updateSocialImageJob(job.id, { status: "failed", error: lastMessage });
					continue;
				}
				if (!pipeline.qcPassed && attempt < attempts) {
					lastMessage = `${providerName(provider)} pipeline QC requested a retry: ${pipeline.qcSummary}`;
					lastJob = updateSocialImageJob(job.id, { status: "failed", error: lastMessage });
					continue;
				}
				const asset = saveGeneratedMedia(pipeline.bytes, {
					mime_type: pipeline.mimeType,
					original_name: `${channel}-${cleanMediaName(title || contentItemId)}.png`,
					alt_text: input.altText || title,
					source: `${provider}${pipeline.usedOverlay ? "+overlay" : "+raw"}`,
				});
				job = updateSocialImageJob(job.id, {
					status: "complete",
					media_asset_id: asset.id,
					media_url: asset.url,
					error: pipeline.qcPassed ? "" : pipeline.qcSummary,
					completed_at: sqlNow(),
				});
				return {
					job,
					asset,
					provider,
					message: `Generated, checked, composed, and attached a ${providerName(provider)} image. ${pipeline.qcSummary}`,
				};
			} catch (error) {
				lastMessage = `${providerName(provider)} image pipeline attempt ${attempt} failed: ${errorMessage(error, "unknown error")}`;
				lastJob = updateSocialImageJob(job.id, { status: "failed", error: lastMessage });
			}
		}
	}

	throw new Error(lastMessage || lastJob?.error || "Image generation failed with every configured provider.");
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
