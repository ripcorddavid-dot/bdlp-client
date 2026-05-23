import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfile, getBusinessProfileDbPath } from "./business-profile-db";
import { getLatestResearchJob } from "./research-db";
import { getPersonas } from "./persona-db";
import { getLatestWebsiteContext } from "./website-context-db";
import { getAiVideoSourceStatus, getComfyUiUrl } from "./ai-video-stack";

export type AiVideoJobStatus = "preview_ready" | "sent_to_comfyui" | "render_queued" | "failed";

export type AiVideoWorkflow = {
	stack: string[];
	strategy_prompt: string;
	image_prompt: string;
	video_prompt: string;
	negative_prompt: string;
	storyboard: string[];
	comfyui_api_prompt: Record<string, unknown>;
	notes: string[];
};

export type AiVideoJob = {
	id: string;
	status: AiVideoJobStatus;
	campaign_goal: string;
	platform: "linkedin" | "x" | "threads" | "newsletter";
	aspect_ratio: "9:16" | "1:1" | "16:9";
	duration_seconds: number;
	visual_style: string;
	reference_mode: "none" | "brand" | "website" | "uploaded";
	workflow: AiVideoWorkflow;
	comfyui_prompt_id: string;
	error: string;
	created_at: string;
	updated_at: string;
};

export type AiVideoJobInput = {
	campaign_goal?: unknown;
	platform?: unknown;
	aspect_ratio?: unknown;
	duration_seconds?: unknown;
	visual_style?: unknown;
	reference_mode?: unknown;
};

type AiVideoJobRow = Omit<AiVideoJob, "workflow"> & {
	workflow: string;
};

let db: DatabaseSync | null = null;

function openAiVideoDb(): DatabaseSync {
	if (db) return db;

	const dbPath = getBusinessProfileDbPath();
	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) mkdirSync(dir, { recursive: true });

	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS ai_video_jobs (
			id TEXT PRIMARY KEY,
			status TEXT NOT NULL DEFAULT 'preview_ready',
			campaign_goal TEXT NOT NULL DEFAULT '',
			platform TEXT NOT NULL DEFAULT 'linkedin',
			aspect_ratio TEXT NOT NULL DEFAULT '9:16',
			duration_seconds INTEGER NOT NULL DEFAULT 8,
			visual_style TEXT NOT NULL DEFAULT '',
			reference_mode TEXT NOT NULL DEFAULT 'brand',
			workflow TEXT NOT NULL DEFAULT '{}',
			comfyui_prompt_id TEXT NOT NULL DEFAULT '',
			error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS ai_video_jobs_created_idx
			ON ai_video_jobs (created_at DESC);
	`);

	return db;
}

function trimText(value: unknown, max = 2000): string {
	return String(value ?? "").trim().slice(0, max);
}

function parseJson<T>(value: string, fallback: T): T {
	try {
		return value ? (JSON.parse(value) as T) : fallback;
	} catch {
		return fallback;
	}
}

function normalizePlatform(value: unknown): AiVideoJob["platform"] {
	const platform = trimText(value, 40).toLowerCase();
	return ["linkedin", "x", "threads", "newsletter"].includes(platform) ? (platform as AiVideoJob["platform"]) : "linkedin";
}

function normalizeAspectRatio(value: unknown): AiVideoJob["aspect_ratio"] {
	const ratio = trimText(value, 20);
	return ["9:16", "1:1", "16:9"].includes(ratio) ? (ratio as AiVideoJob["aspect_ratio"]) : "9:16";
}

function normalizeReferenceMode(value: unknown): AiVideoJob["reference_mode"] {
	const mode = trimText(value, 20).toLowerCase();
	return ["none", "brand", "website", "uploaded"].includes(mode) ? (mode as AiVideoJob["reference_mode"]) : "brand";
}

function normalizeDuration(value: unknown): number {
	const duration = Number.parseInt(String(value ?? "8"), 10);
	return Math.max(4, Math.min(20, Number.isFinite(duration) ? duration : 8));
}

function shortText(value: string, max = 280): string {
	const clean = value.replace(/\s+/g, " ").trim();
	return clean.length > max ? `${clean.slice(0, max - 3)}...` : clean;
}

function listFromText(value: string, limit = 3): string[] {
	return value
		.split(/\r?\n+/)
		.map((item) => item.trim().replace(/^[-*]\s+/, ""))
		.filter(Boolean)
		.slice(0, limit);
}

function latestResearchAngles(): string[] {
	const brief = getLatestResearchJob()?.brief;
	if (!brief?.sections) return [];
	return Object.values(brief.sections)
		.flatMap((section) => [section.title, section.summary, ...(section.bullets || [])])
		.filter(Boolean)
		.map((item) => shortText(String(item), 150))
		.slice(0, 5);
}

function buildWorkflow(input: Required<Omit<AiVideoJobInput, "duration_seconds">> & { duration_seconds: number }): AiVideoWorkflow {
	const profile = getBusinessProfile();
	const personas = getPersonas();
	const website = getLatestWebsiteContext();
	const sources = getAiVideoSourceStatus();
	const primaryPersona = personas[0];
	const researchAngles = latestResearchAngles();
	const campaignGoal = trimText(input.campaign_goal, 500) || "Create a helpful short educational marketing video.";
	const visualStyle = trimText(input.visual_style, 180) || "cinematic, clean, realistic, premium but human";
	const businessContext = [
		profile.business_name,
		profile.industry,
		shortText(profile.offer_summary, 220),
		shortText(profile.brand_voice, 220),
		primaryPersona ? `Audience: ${primaryPersona.name} - ${shortText(primaryPersona.bio || primaryPersona.pain_points, 180)}` : "",
		website ? `Website context: ${shortText(website.important_context, 220)}` : "",
		...researchAngles.map((angle) => `Research: ${angle}`),
	]
		.filter(Boolean)
		.join("\n");

	const strategyPrompt = `Create a short ${input.platform} video concept for ${profile.business_name}.
Goal: ${campaignGoal}
Context:
${businessContext}
Output must feel useful first, lightly promotional second. Use a sharp hook, one practical insight, and a clear next step.`;

	const imagePrompt = `${visualStyle}. Branded marketing still for ${profile.business_name}. ${campaignGoal}. Show the core idea visually with natural lighting, clean composition, trustworthy human details, no clutter, no fake UI text, suitable for ${input.aspect_ratio} social video. Brand voice: ${shortText(profile.brand_voice, 180)}.`;

	const videoPrompt = `Animate the generated still into a ${input.duration_seconds} second ${input.aspect_ratio} short video. Camera movement: slow confident push-in with subtle parallax. Mood: intelligent, helpful, warm. Narrative: hook in first 2 seconds, show the problem, reveal one useful insight, end with space for caption overlay. Keep motion realistic and avoid warped faces, distorted hands, unreadable text, or fast cuts.`;

	const storyboard = [
		"0-2s: Visual hook that makes the audience stop scrolling.",
		"2-5s: Show the practical problem or missed opportunity.",
		"5-8s: Reveal one useful insight from the business context or fresh research.",
		"8s+: Hold a clean final frame for caption, CTA, or scheduling overlay.",
	].slice(0, input.duration_seconds <= 8 ? 4 : 5);

	return {
		stack: [
			"Kimi/local LLM generates strategy and visual prompts.",
			"ComfyUI receives the workflow blueprint through its local API.",
			"Flux/x-flux-comfyui creates the first strong image frame.",
			"Wan 2.2 turns image/prompt into short video motion.",
			"ComfyUI upscaler/export workflow prepares the asset for scheduling.",
			"BDLP Content Calendar schedules the approved post video.",
		],
		strategy_prompt: strategyPrompt,
		image_prompt: imagePrompt,
		video_prompt: videoPrompt,
		negative_prompt:
			"low quality, blurry, distorted hands, warped face, unreadable text, fake logos, stock photo look, overexposed, jump cuts, flicker, aggressive sales tone",
		storyboard,
		comfyui_api_prompt: {
			"1": {
				class_type: "PrimitiveStringMultiline",
				inputs: {
					value: [
						"BDLP AI Video Studio bridge preview",
						"",
						`ComfyUI URL: ${getComfyUiUrl()}`,
						`Platform: ${input.platform}`,
						`Aspect ratio: ${input.aspect_ratio}`,
						`Duration: ${input.duration_seconds}s`,
						"",
						"Strategy prompt:",
						strategyPrompt,
						"",
						"Flux image prompt:",
						imagePrompt,
						"",
						"Wan 2.2 motion prompt:",
						videoPrompt,
						"",
						"Production mapping notes:",
						"- Replace this text preview with real Flux image nodes once the Flux model weights are installed.",
						"- Replace the motion section with real Wan 2.2 video nodes once Wan checkpoints are installed.",
						"- Keep this bridge prompt for health checks because it requires no model weights.",
					].join("\n"),
				},
			},
			"2": {
				class_type: "PreviewAny",
				inputs: {
					source: ["1", 0],
				},
			},
		},
		notes: [
			`Reference mode: ${input.reference_mode}.`,
			`Detected visual source zips: ${sources.filter((source) => source.present).length}/${sources.length}.`,
			`Installed visual worker folders: ${sources.filter((source) => source.installed).length}/${sources.length}.`,
			"ComfyUI send uses a real text-preview API prompt today; full Flux/Wan rendering is the next model-weight and node-mapping step.",
			...listFromText(profile.common_objections, 2).map((item) => `Objection to avoid/answer: ${item}`),
		],
	};
}

function renderSizeForAspectRatio(aspectRatio: AiVideoJob["aspect_ratio"]): { width: number; height: number } {
	if (aspectRatio === "1:1") return { width: 256, height: 256 };
	if (aspectRatio === "16:9") return { width: 320, height: 192 };
	return { width: 192, height: 320 };
}

function buildWan22TestRenderPrompt(job: AiVideoJob): Record<string, unknown> {
	const size = renderSizeForAspectRatio(job.aspect_ratio);
	const positive = [
		job.workflow.image_prompt,
		job.workflow.video_prompt,
		"short social marketing video, realistic movement, steady camera, premium natural lighting, useful educational tone, no readable text in frame",
	].filter(Boolean).join("\n");
	const negative = job.workflow.negative_prompt || "blurry, low quality, distorted face, distorted hands, unreadable text, flicker, fast cuts, watermark";

	return {
		"1": { class_type: "UNETLoader", inputs: { unet_name: "wan2.2_ti2v_5B_fp16.safetensors", weight_dtype: "fp8_e4m3fn_fast" } },
		"2": { class_type: "CLIPLoader", inputs: { clip_name: "umt5_xxl_fp8_e4m3fn_scaled.safetensors", type: "wan", device: "cpu" } },
		"3": { class_type: "VAELoader", inputs: { vae_name: "wan2.2_vae.safetensors" } },
		"4": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: positive } },
		"5": { class_type: "CLIPTextEncode", inputs: { clip: ["2", 0], text: negative } },
		"6": {
			class_type: "Wan22ImageToVideoLatent",
			inputs: { vae: ["3", 0], width: size.width, height: size.height, length: 17, batch_size: 1 },
		},
		"7": {
			class_type: "KSampler",
			inputs: {
				model: ["1", 0],
				seed: Math.floor(Math.random() * 1_000_000_000),
				steps: 6,
				cfg: 3,
				sampler_name: "uni_pc",
				scheduler: "simple",
				positive: ["4", 0],
				negative: ["5", 0],
				latent_image: ["6", 0],
				denoise: 1,
			},
		},
		"8": { class_type: "VAEDecode", inputs: { samples: ["7", 0], vae: ["3", 0] } },
		"9": { class_type: "CreateVideo", inputs: { images: ["8", 0], fps: 8 } },
		"10": {
			class_type: "SaveVideo",
			inputs: {
				video: ["9", 0],
				filename_prefix: `bdlp-video-test/${job.id.slice(0, 8)}_wan22_5b`,
				format: "mp4",
				codec: "h264",
			},
		},
	};
}

function jobFromRow(row: AiVideoJobRow): AiVideoJob {
	const status = ["preview_ready", "sent_to_comfyui", "render_queued", "failed"].includes(row.status) ? (row.status as AiVideoJobStatus) : "failed";
	return {
		...row,
		status,
		platform: normalizePlatform(row.platform),
		aspect_ratio: normalizeAspectRatio(row.aspect_ratio),
		reference_mode: normalizeReferenceMode(row.reference_mode),
		workflow: parseJson<AiVideoWorkflow>(row.workflow, {
			stack: [],
			strategy_prompt: "",
			image_prompt: "",
			video_prompt: "",
			negative_prompt: "",
			storyboard: [],
			comfyui_api_prompt: {},
			notes: [],
		}),
	};
}

export function getAiVideoJobs(limit = 12): AiVideoJob[] {
	const rows = openAiVideoDb()
		.prepare("SELECT * FROM ai_video_jobs ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(50, limit))) as AiVideoJobRow[];
	return rows.map(jobFromRow);
}

export function getAiVideoJob(id: string): AiVideoJob | null {
	const row = openAiVideoDb().prepare("SELECT * FROM ai_video_jobs WHERE id = ?").get(trimText(id, 80)) as AiVideoJobRow | undefined;
	return row ? jobFromRow(row) : null;
}

export function createAiVideoJob(input: AiVideoJobInput): AiVideoJob {
	const normalized = {
		campaign_goal: trimText(input.campaign_goal, 500) || "Create a short helpful brand video from the latest content context.",
		platform: normalizePlatform(input.platform),
		aspect_ratio: normalizeAspectRatio(input.aspect_ratio),
		duration_seconds: normalizeDuration(input.duration_seconds),
		visual_style: trimText(input.visual_style, 180) || "cinematic, clean, realistic, premium but human",
		reference_mode: normalizeReferenceMode(input.reference_mode),
	};
	const id = randomBytes(16).toString("hex");
	const workflow = buildWorkflow(normalized);

	openAiVideoDb()
		.prepare(`
			INSERT INTO ai_video_jobs (
				id, status, campaign_goal, platform, aspect_ratio, duration_seconds,
				visual_style, reference_mode, workflow, created_at, updated_at
			)
			VALUES (?, 'preview_ready', ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		`)
		.run(
			id,
			normalized.campaign_goal,
			normalized.platform,
			normalized.aspect_ratio,
			normalized.duration_seconds,
			normalized.visual_style,
			normalized.reference_mode,
			JSON.stringify(workflow),
		);

	const job = getAiVideoJob(id);
	if (!job) throw new Error("AI video job could not be created.");
	return job;
}

export async function sendAiVideoJobToComfyUi(id: string): Promise<AiVideoJob> {
	const job = getAiVideoJob(id);
	if (!job) throw new Error("AI video job not found.");

	try {
		const response = await fetch(`${getComfyUiUrl()}/prompt`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				client_id: "bdlp-astro-ai-video",
				prompt: job.workflow.comfyui_api_prompt,
			}),
			signal: AbortSignal.timeout(6000),
		});
		const result = (await response.json().catch(() => ({}))) as { prompt_id?: string; error?: string };
		if (!response.ok) throw new Error(result.error || `ComfyUI returned HTTP ${response.status}.`);

		openAiVideoDb()
			.prepare("UPDATE ai_video_jobs SET status = 'sent_to_comfyui', comfyui_prompt_id = ?, error = '', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
			.run(trimText(result.prompt_id, 180), id);
	} catch (error) {
		openAiVideoDb()
			.prepare("UPDATE ai_video_jobs SET status = 'failed', error = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
			.run(error instanceof Error ? error.message : "Could not send workflow to ComfyUI.", id);
	}

	const updated = getAiVideoJob(id);
	if (!updated) throw new Error("AI video job disappeared after ComfyUI send attempt.");
	return updated;
}

export async function queueAiVideoTestRender(id: string): Promise<AiVideoJob> {
	const job = getAiVideoJob(id);
	if (!job) throw new Error("AI video job not found.");

	try {
		const response = await fetch(`${getComfyUiUrl()}/prompt`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				client_id: "bdlp-astro-ai-video-render",
				prompt: buildWan22TestRenderPrompt(job),
			}),
			signal: AbortSignal.timeout(8000),
		});
		const result = (await response.json().catch(() => ({}))) as { prompt_id?: string; error?: string; node_errors?: unknown };
		if (!response.ok || !result.prompt_id) throw new Error(result.error || `ComfyUI returned HTTP ${response.status}.`);

		openAiVideoDb()
			.prepare("UPDATE ai_video_jobs SET status = 'render_queued', comfyui_prompt_id = ?, error = '', updated_at = CURRENT_TIMESTAMP WHERE id = ?")
			.run(trimText(result.prompt_id, 180), id);
	} catch (error) {
		openAiVideoDb()
			.prepare("UPDATE ai_video_jobs SET status = 'failed', error = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?")
			.run(error instanceof Error ? error.message : "Could not queue Wan2.2 test render.", id);
	}

	const updated = getAiVideoJob(id);
	if (!updated) throw new Error("AI video job disappeared after render queue attempt.");
	return updated;
}

export async function getAiVideoRenderStatus(id: string): Promise<{ state: string; outputs: Array<{ filename: string; subfolder: string; type: string; url: string; media_type: string }>; message: string }> {
	const job = getAiVideoJob(id);
	if (!job?.comfyui_prompt_id) return { state: "missing", outputs: [], message: "No ComfyUI render prompt has been queued yet." };

	const response = await fetch(`${getComfyUiUrl()}/history/${encodeURIComponent(job.comfyui_prompt_id)}`, {
		signal: AbortSignal.timeout(5000),
	});
	const history = (await response.json().catch(() => ({}))) as Record<string, { status?: { completed?: boolean; status_str?: string }; outputs?: Record<string, { images?: Array<{ filename: string; subfolder: string; type: string }> }> }>;
	const entry = history[job.comfyui_prompt_id];
	if (!entry) return { state: "running", outputs: [], message: "ComfyUI is still rendering or waiting in the queue." };
	const outputs = Object.values(entry.outputs || {})
		.flatMap((output) => [
			...(Array.isArray((output as { videos?: unknown }).videos) ? (output as { videos: Array<{ filename: string; subfolder: string; type: string }> }).videos : []),
			...(Array.isArray((output as { gifs?: unknown }).gifs) ? (output as { gifs: Array<{ filename: string; subfolder: string; type: string }> }).gifs : []),
			...(Array.isArray(output.images) ? output.images : []),
		])
		.map((file) => ({
			filename: file.filename,
			subfolder: file.subfolder,
			type: file.type,
			url: `${getComfyUiUrl()}/view?filename=${encodeURIComponent(file.filename)}&subfolder=${encodeURIComponent(file.subfolder)}&type=${encodeURIComponent(file.type)}`,
			media_type: /\.(mp4|webm|mov|mkv)$/i.test(file.filename) ? "video" : /\.(gif)$/i.test(file.filename) ? "image" : "image",
		}));
	const state = entry.status?.completed ? "complete" : entry.status?.status_str || "running";
	return {
		state,
		outputs,
		message: outputs.length > 0 ? "Video render finished." : "ComfyUI render status checked.",
	};
}
