import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";
import { getServerEnv } from "./env";

export type MediaAsset = {
	id: string;
	filename: string;
	original_name: string;
	mime_type: string;
	size: number;
	url: string;
	storage_path: string;
	alt_text: string;
	source: string;
	created_at: string;
	updated_at: string;
};

type MediaAssetRow = Omit<MediaAsset, "size"> & {
	size: number | string;
};

type MediaInput = {
	alt_text?: unknown;
	source?: unknown;
};

type GeneratedMediaInput = MediaInput & {
	original_name?: unknown;
	mime_type?: unknown;
};

const maxUploadBytes = 12 * 1024 * 1024;
const maxGeneratedImageBytes = 25 * 1024 * 1024;
const allowedMimeTypes = new Set([
	"image/jpeg",
	"image/png",
	"image/gif",
	"image/webp",
	"application/pdf",
	"text/plain",
	"text/markdown",
	"text/csv",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);
const extensionByMime: Record<string, string> = {
	"image/jpeg": ".jpg",
	"image/png": ".png",
	"image/gif": ".gif",
	"image/webp": ".webp",
	"application/pdf": ".pdf",
	"text/plain": ".txt",
	"text/markdown": ".md",
	"text/csv": ".csv",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
};
const mimeByExtension: Record<string, string> = Object.fromEntries(Object.entries(extensionByMime).map(([mime, ext]) => [ext, mime]));

let db: DatabaseSync | null = null;

function openMediaDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS media_assets (
			id TEXT PRIMARY KEY,
			filename TEXT NOT NULL DEFAULT '',
			original_name TEXT NOT NULL DEFAULT '',
			mime_type TEXT NOT NULL DEFAULT '',
			size INTEGER NOT NULL DEFAULT 0,
			url TEXT NOT NULL DEFAULT '',
			storage_path TEXT NOT NULL DEFAULT '',
			alt_text TEXT NOT NULL DEFAULT '',
			source TEXT NOT NULL DEFAULT 'astro-upload',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS media_assets_created_at_idx
			ON media_assets (created_at DESC);
	`);

	return db;
}

function uploadsRoot(): string {
	const uploadDir = getServerEnv("BDLP_UPLOAD_DIR");
	if (uploadDir) return path.resolve(uploadDir);
	return path.resolve(process.cwd(), "public", "uploads");
}

export function resolveMediaStoragePath(asset: Pick<MediaAsset, "storage_path" | "url">): string {
	const savedPath = path.resolve(asset.storage_path || "");
	if (savedPath && existsSync(savedPath)) return savedPath;

	const cleanUrl = String(asset.url || "").replace(/\\/g, "/");
	if (!cleanUrl.startsWith("/uploads/")) return savedPath;

	return path.join(uploadsRoot(), cleanUrl.replace(/^\/uploads\//, ""));
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function cleanFilename(value: unknown): string {
	return trimText(value, 180)
		.replace(/[^\w.\- ]+/g, "")
		.replace(/\s+/g, "-")
		.replace(/-+/g, "-")
		.replace(/^\.+/, "")
		.toLowerCase() || "upload";
}

function extensionForFile(file: File): string {
	const fromMime = extensionByMime[file.type] || "";
	const fromName = path.extname(file.name || "").toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 12);
	return fromMime || fromName || ".bin";
}

function extensionForMime(mimeType: string, originalName = ""): string {
	const fromMime = extensionByMime[mimeType] || "";
	const fromName = path.extname(originalName || "").toLowerCase().replace(/[^.a-z0-9]/g, "").slice(0, 12);
	return fromMime || fromName || ".bin";
}

function assetFromRow(row: MediaAssetRow): MediaAsset {
	return {
		...row,
		size: Number(row.size) || 0,
	};
}

export function getMediaAssets(limit = 80): MediaAsset[] {
	const rows = openMediaDb()
		.prepare("SELECT * FROM media_assets ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(200, limit))) as MediaAssetRow[];

	return rows.map(assetFromRow);
}

export function getMediaAsset(id: string): MediaAsset | null {
	const row = openMediaDb().prepare("SELECT * FROM media_assets WHERE id = ?").get(id) as MediaAssetRow | undefined;
	return row ? assetFromRow(row) : null;
}

export function getMediaAssetsByIds(ids: string[]): MediaAsset[] {
	const cleanIds = [...new Set(ids.map((id) => String(id || "").trim()).filter(Boolean))];
	if (!cleanIds.length) return [];
	const assets = cleanIds.map((id) => getMediaAsset(id)).filter((asset): asset is MediaAsset => Boolean(asset));
	return assets.sort((left, right) => cleanIds.indexOf(left.id) - cleanIds.indexOf(right.id));
}

export function getMediaAssetByUrl(url: string): MediaAsset | null {
	const cleanUrl = String(url || "").trim();
	if (!cleanUrl.startsWith("/uploads/")) return null;
	const row = openMediaDb().prepare("SELECT * FROM media_assets WHERE url = ?").get(cleanUrl) as MediaAssetRow | undefined;
	return row ? assetFromRow(row) : null;
}

function decodePdfBestEffort(buffer: Buffer): string {
	const raw = buffer.toString("latin1");
	const literalStrings = [...raw.matchAll(/\(([^()]{12,500})\)/g)]
		.map((match) => match[1])
		.join(" ");
	return literalStrings
		.replace(/\\[rn]/g, " ")
		.replace(/\\([()\\])/g, "$1")
		.replace(/[^\x09\x0a\x0d\x20-\x7e]+/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

export function mediaAssetTextExcerpt(asset: MediaAsset, maxLength = 2400): string {
	try {
		const resolvedPath = resolveMediaStoragePath(asset);
		if (!existsSync(resolvedPath)) return "";
		const buffer = readFileSync(resolvedPath);
		let text = "";
		if (/^text\/|markdown|csv/i.test(asset.mime_type) || /\.(txt|md|csv)$/i.test(asset.original_name)) {
			text = buffer.toString("utf8");
		} else if (asset.mime_type === "application/pdf" || /\.pdf$/i.test(asset.original_name)) {
			text = decodePdfBestEffort(buffer);
		}
		return text.replace(/\s+/g, " ").trim().slice(0, maxLength);
	} catch {
		return "";
	}
}

export async function saveUploadedMedia(file: File, input: MediaInput = {}): Promise<MediaAsset> {
	if (!file || !file.name) throw new Error("Choose a file to upload.");
	const ext = extensionForFile(file);
	const mimeType = file.type || mimeByExtension[ext] || "application/octet-stream";
	if (!allowedMimeTypes.has(mimeType)) throw new Error("This file type is not allowed.");
	if (file.size <= 0) throw new Error("The selected file is empty.");
	if (file.size > maxUploadBytes) throw new Error("Uploads are limited to 12 MB.");

	const id = randomUUID();
	const now = new Date();
	const monthDir = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}`;
	const filename = `${id}${ext}`;
	const uploadDir = path.join(uploadsRoot(), monthDir);
	const storagePath = path.join(uploadDir, filename);
	const publicUrl = `/uploads/${monthDir}/${filename}`.replace(/\\/g, "/");
	mkdirSync(uploadDir, { recursive: true });
	writeFileSync(storagePath, Buffer.from(await file.arrayBuffer()));

	openMediaDb().prepare(`
		INSERT INTO media_assets (
			id,
			filename,
			original_name,
			mime_type,
			size,
			url,
			storage_path,
			alt_text,
			source,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		id,
		filename,
		cleanFilename(file.name),
		mimeType,
		file.size,
		publicUrl,
		storagePath,
		trimText(input.alt_text, 240),
		trimText(input.source, 80) || "astro-upload",
	);

	const saved = getMediaAsset(id);
	if (!saved) throw new Error("Media asset could not be saved.");
	return saved;
}

export function saveGeneratedMedia(bytes: Buffer, input: GeneratedMediaInput = {}): MediaAsset {
	const mimeType = trimText(input.mime_type, 80) || "image/png";
	if (!mimeType.startsWith("image/") || !allowedMimeTypes.has(mimeType)) {
		throw new Error("Generated media must be a supported image type.");
	}
	if (!bytes || bytes.length <= 0) throw new Error("Generated image is empty.");
	if (bytes.length > maxGeneratedImageBytes) throw new Error("Generated images are limited to 25 MB.");

	const id = randomUUID();
	const now = new Date();
	const monthDir = `${now.getFullYear()}/${String(now.getMonth() + 1).padStart(2, "0")}`;
	const originalName = cleanFilename(input.original_name || "generated-social-image");
	const ext = extensionForMime(mimeType, originalName);
	const filename = `${id}${ext}`;
	const uploadDir = path.join(uploadsRoot(), monthDir);
	const storagePath = path.join(uploadDir, filename);
	const publicUrl = `/uploads/${monthDir}/${filename}`.replace(/\\/g, "/");
	mkdirSync(uploadDir, { recursive: true });
	writeFileSync(storagePath, bytes);

	openMediaDb().prepare(`
		INSERT INTO media_assets (
			id,
			filename,
			original_name,
			mime_type,
			size,
			url,
			storage_path,
			alt_text,
			source,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(
		id,
		filename,
		originalName,
		mimeType,
		bytes.length,
		publicUrl,
		storagePath,
		trimText(input.alt_text, 240),
		trimText(input.source, 80) || "astro-generated",
	);

	const saved = getMediaAsset(id);
	if (!saved) throw new Error("Generated media asset could not be saved.");
	return saved;
}

export function deleteMediaAsset(id: string): boolean {
	const asset = getMediaAsset(id);
	if (!asset) return false;

	const root = uploadsRoot();
	const resolvedPath = path.resolve(resolveMediaStoragePath(asset));
	if (resolvedPath.startsWith(`${root}${path.sep}`) && existsSync(resolvedPath)) {
		try {
			unlinkSync(resolvedPath);
		} catch {
			// Windows can briefly lock freshly served images; removing the DB row is still safe.
		}
	}

	const result = openMediaDb().prepare("DELETE FROM media_assets WHERE id = ?").run(id);
	return result.changes > 0;
}
