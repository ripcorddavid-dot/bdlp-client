import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { getServerEnv } from "./env";

export type AiVideoSourceKey = "comfyui" | "wan22" | "xflux";

export type AiVideoSourceStatus = {
	key: AiVideoSourceKey;
	label: string;
	role: string;
	path: string;
	installed_path: string;
	present: boolean;
	installed: boolean;
	size_mb: number;
	status: "installed" | "found" | "missing";
};

export type AiVideoModelStatus = {
	ready_for_video: boolean;
	model_file_count: number;
	total_model_gb: number;
	largest_files: Array<{ path: string; size_gb: number }>;
	required_folders: Array<{ label: string; path: string; present: boolean; model_files: number }>;
	message: string;
};

const defaultSourceRoot = "c:\\Users\\David Dinkelman\\Desktop\\AI open source";
const defaultWorkerRoot = path.join(process.cwd(), "ai-video-worker");
const defaultComfyUiRoot = getServerEnv("BDLP_COMFYUI_PATH") || path.join(defaultWorkerRoot, "ComfyUI-master");

const sourceDefinitions: Array<Omit<AiVideoSourceStatus, "present" | "installed" | "size_mb" | "status">> = [
	{
		key: "comfyui",
		label: "ComfyUI",
		role: "Local node workflow engine and API bridge.",
		path: getServerEnv("BDLP_COMFYUI_ZIP_PATH") || path.join(defaultSourceRoot, "ComfyUI-master.zip"),
		installed_path: defaultComfyUiRoot,
	},
	{
		key: "wan22",
		label: "Wan 2.2",
		role: "Short video model layer for prompt-to-video and image-to-video workflows.",
		path: getServerEnv("BDLP_WAN22_ZIP_PATH") || path.join(defaultSourceRoot, "Wan2.2-main.zip"),
		installed_path: getServerEnv("BDLP_WAN22_PATH") || path.join(defaultWorkerRoot, "Wan2.2-main"),
	},
	{
		key: "xflux",
		label: "x-flux-comfyui",
		role: "Flux image generation nodes for ComfyUI.",
		path: getServerEnv("BDLP_XFLUX_ZIP_PATH") || path.join(defaultSourceRoot, "x-flux-comfyui-main.zip"),
		installed_path: getServerEnv("BDLP_XFLUX_PATH") || path.join(defaultWorkerRoot, "x-flux-comfyui-main"),
	},
];

export function getComfyUiUrl(): string {
	return getServerEnv("BDLP_COMFYUI_URL", "http://127.0.0.1:8188").replace(/\/+$/, "");
}

export function isAiVideoGenerationPaused(): boolean {
	return getServerEnv("BDLP_AI_VIDEO_PAUSED", "true").toLowerCase() !== "false";
}

export function getAiVideoSourceStatus(): AiVideoSourceStatus[] {
	return sourceDefinitions.map((source) => {
		const present = existsSync(source.path);
		const installed = existsSync(source.installed_path);
		const size = present ? statSync(source.path).size : 0;
		return {
			...source,
			present,
			installed,
			size_mb: Math.round((size / 1024 / 1024) * 10) / 10,
			status: installed ? "installed" : present ? "found" : "missing",
		};
	});
}

function listModelFiles(root: string): Array<{ path: string; size: number }> {
	if (!existsSync(root)) return [];
	const wanted = new Set([".safetensors", ".ckpt", ".pt", ".pth", ".bin", ".gguf"]);
	const files: Array<{ path: string; size: number }> = [];
	const queue = [root];

	while (queue.length > 0) {
		const current = queue.shift();
		if (!current) continue;
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			const fullPath = path.join(current, entry.name);
			if (entry.isDirectory()) {
				queue.push(fullPath);
				continue;
			}
			if (!entry.isFile()) continue;
			const ext = path.extname(entry.name).toLowerCase();
			if (!wanted.has(ext)) continue;
			const size = statSync(fullPath).size;
			if (size > 1024 * 1024) files.push({ path: fullPath, size });
		}
	}

	return files;
}

export function getAiVideoModelStatus(): AiVideoModelStatus {
	const modelRoot = path.join(defaultComfyUiRoot, "models");
	const requiredFolders = [
		{ label: "Diffusion / video models", path: path.join(modelRoot, "diffusion_models") },
		{ label: "Checkpoints", path: path.join(modelRoot, "checkpoints") },
		{ label: "Text encoders", path: path.join(modelRoot, "text_encoders") },
		{ label: "CLIP", path: path.join(modelRoot, "clip") },
		{ label: "VAE", path: path.join(modelRoot, "vae") },
		{ label: "x-flux extras", path: path.join(modelRoot, "xlabs") },
	];
	const folders = requiredFolders.map((folder) => {
		const modelFiles = listModelFiles(folder.path);
		return {
			label: folder.label,
			path: folder.path,
			present: existsSync(folder.path),
			model_files: modelFiles.length,
		};
	});
	const allFiles = listModelFiles(modelRoot);
	const totalSize = allFiles.reduce((sum, file) => sum + file.size, 0);
	const largestFiles = allFiles
		.sort((a, b) => b.size - a.size)
		.slice(0, 8)
		.map((file) => ({ path: file.path, size_gb: Math.round((file.size / 1024 / 1024 / 1024) * 100) / 100 }));
	const hasDiffusionModel = folders.some((folder) => ["Diffusion / video models", "Checkpoints"].includes(folder.label) && folder.model_files > 0);
	const hasTextEncoder = folders.some((folder) => ["Text encoders", "CLIP"].includes(folder.label) && folder.model_files > 0);
	const hasVae = folders.some((folder) => folder.label === "VAE" && folder.model_files > 0);
	const ready = hasDiffusionModel && hasTextEncoder && hasVae;
	const paused = isAiVideoGenerationPaused();

	return {
		ready_for_video: !paused && ready,
		model_file_count: allFiles.length,
		total_model_gb: Math.round((totalSize / 1024 / 1024 / 1024) * 100) / 100,
		largest_files: largestFiles,
		required_folders: folders,
		message: paused
			? "Video generation is paused while text and image production are being refined."
			: ready
			? "Video model weights are present. A real render workflow can be mapped next."
			: "ComfyUI is running, but video generation is blocked because the Flux/Wan model weights are not installed in ComfyUI models folders.",
	};
}

export async function getComfyUiHealth(): Promise<{ ok: boolean; url: string; message: string; data?: unknown }> {
	const url = getComfyUiUrl();
	try {
		const response = await fetch(`${url}/system_stats`, { signal: AbortSignal.timeout(3000) });
		const data = await response.json().catch(() => null);
		return {
			ok: response.ok,
			url,
			message: response.ok ? "ComfyUI API is reachable." : `ComfyUI returned HTTP ${response.status}.`,
			data,
		};
	} catch (error) {
		return {
			ok: false,
			url,
			message: error instanceof Error ? error.message : "ComfyUI API is not reachable.",
		};
	}
}
