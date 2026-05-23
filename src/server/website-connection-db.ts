import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";
import { getServerEnvAny } from "./env";

export type WebsiteConnectionStatus = "needs_login" | "verified" | "ready" | "failed";
export type WebsiteConnectionPlatform = "wordpress" | "manual";
export type WebsiteConnectionAuthType = "wordpress_application_password" | "n8n_credential" | "manual";

export type WebsiteConnection = {
	id: string;
	site_label: string;
	site_url: string;
	platform: WebsiteConnectionPlatform;
	api_base_url: string;
	username: string;
	auth_type: WebsiteConnectionAuthType;
	credential_name: string;
	status: WebsiteConnectionStatus;
	can_publish_posts: number;
	can_publish_pages: number;
	notes: string;
	secret_present: boolean;
	last_verified_at: string;
	last_verified_message: string;
	created_at: string;
	updated_at: string;
};

export type WebsiteConnectionInput = {
	id?: unknown;
	site_label?: unknown;
	site_url?: unknown;
	platform?: unknown;
	api_base_url?: unknown;
	username?: unknown;
	auth_type?: unknown;
	credential_name?: unknown;
	application_password?: unknown;
	status?: unknown;
	can_publish_posts?: unknown;
	can_publish_pages?: unknown;
	notes?: unknown;
	last_verified_at?: unknown;
	last_verified_message?: unknown;
};

type WebsiteConnectionRow = Omit<WebsiteConnection, "secret_present"> & {
	application_password: string;
};

let db: DatabaseSync | null = null;
const encryptedSecretPrefix = "bdlp:v1:";

function openWebsiteConnectionDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS website_connections (
			id TEXT PRIMARY KEY,
			site_label TEXT NOT NULL DEFAULT '',
			site_url TEXT NOT NULL DEFAULT '',
			platform TEXT NOT NULL DEFAULT 'wordpress',
			api_base_url TEXT NOT NULL DEFAULT '',
			username TEXT NOT NULL DEFAULT '',
			auth_type TEXT NOT NULL DEFAULT 'wordpress_application_password',
			credential_name TEXT NOT NULL DEFAULT '',
			application_password TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'needs_login',
			can_publish_posts INTEGER NOT NULL DEFAULT 1,
			can_publish_pages INTEGER NOT NULL DEFAULT 0,
			notes TEXT NOT NULL DEFAULT '',
			last_verified_at TEXT NOT NULL DEFAULT '',
			last_verified_message TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS website_connections_status_idx
			ON website_connections (platform, status);
	`);

	return db;
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function boolInt(value: unknown, fallback: number): number {
	const raw = String(value ?? "").trim().toLowerCase();
	if (!raw) return fallback;
	return ["1", "true", "yes", "on"].includes(raw) ? 1 : 0;
}

function normalizePlatform(value: unknown): WebsiteConnectionPlatform {
	const platform = String(value || "wordpress").trim();
	return platform === "manual" ? "manual" : "wordpress";
}

function normalizeAuthType(value: unknown): WebsiteConnectionAuthType {
	const authType = String(value || "wordpress_application_password").trim();
	if (authType === "n8n_credential" || authType === "manual") return authType;
	return "wordpress_application_password";
}

function normalizeStatus(value: unknown): WebsiteConnectionStatus {
	const status = String(value || "needs_login").trim();
	return ["needs_login", "verified", "ready", "failed"].includes(status) ? (status as WebsiteConnectionStatus) : "needs_login";
}

function safeUrl(value: unknown): string {
	const raw = trimText(value, 1000).replace(/\/+$/, "");
	if (!raw) return "";
	try {
		const url = new URL(raw);
		return /^https?:$/i.test(url.protocol) ? url.toString().replace(/\/+$/, "") : "";
	} catch {
		return "";
	}
}

function wordpressApiBase(siteUrl: string, value: unknown): string {
	const explicit = safeUrl(value);
	if (explicit) return explicit.replace(/\/wp-json\/?$/i, "/wp-json");
	if (!siteUrl) return "";
	return `${siteUrl}/wp-json`;
}

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function secretKey(): Buffer | null {
	const secret = getServerEnvAny(["BDLP_SECRET_KEY", "ASTRO_SECRET_KEY"]);
	return secret ? createHash("sha256").update(secret).digest() : null;
}

function encryptSecret(value: string): string {
	if (!value || value.startsWith(encryptedSecretPrefix)) return value;
	const key = secretKey();
	if (!key) return value;

	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return `${encryptedSecretPrefix}${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptSecret(value: string): string {
	if (!value || !value.startsWith(encryptedSecretPrefix)) return value;
	const key = secretKey();
	if (!key) throw new Error("BDLP_SECRET_KEY is required to read encrypted website credentials.");

	try {
		const [ivText, tagText, encryptedText] = value.slice(encryptedSecretPrefix.length).split(".");
		const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
		decipher.setAuthTag(Buffer.from(tagText, "base64url"));
		return Buffer.concat([
			decipher.update(Buffer.from(encryptedText, "base64url")),
			decipher.final(),
		]).toString("utf8");
	} catch {
		throw new Error("Website credential could not be decrypted. Check BDLP_SECRET_KEY.");
	}
}

function connectionFromRow(row: WebsiteConnectionRow): WebsiteConnection {
	return {
		id: row.id,
		site_label: row.site_label,
		site_url: row.site_url,
		platform: normalizePlatform(row.platform),
		api_base_url: row.api_base_url,
		username: row.username,
		auth_type: normalizeAuthType(row.auth_type),
		credential_name: row.credential_name,
		status: normalizeStatus(row.status),
		can_publish_posts: Number(row.can_publish_posts) ? 1 : 0,
		can_publish_pages: Number(row.can_publish_pages) ? 1 : 0,
		notes: row.notes,
		secret_present: Boolean(row.application_password),
		last_verified_at: row.last_verified_at,
		last_verified_message: row.last_verified_message,
		created_at: row.created_at,
		updated_at: row.updated_at,
	};
}

export function getWebsiteConnections(limit = 50): WebsiteConnection[] {
	const rows = openWebsiteConnectionDb()
		.prepare("SELECT * FROM website_connections ORDER BY datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as WebsiteConnectionRow[];
	return rows.map(connectionFromRow);
}

export function getWebsiteConnection(id: string): WebsiteConnection | null {
	const row = openWebsiteConnectionDb().prepare("SELECT * FROM website_connections WHERE id = ?").get(trimText(id, 80)) as WebsiteConnectionRow | undefined;
	return row ? connectionFromRow(row) : null;
}

export function getWebsiteConnectionSecret(id: string): string {
	return decryptSecret(getWebsiteConnectionStoredSecret(id));
}

function getWebsiteConnectionStoredSecret(id: string): string {
	const row = openWebsiteConnectionDb().prepare("SELECT application_password FROM website_connections WHERE id = ?").get(trimText(id, 80)) as { application_password: string } | undefined;
	return row?.application_password || "";
}

export function saveWebsiteConnection(input: WebsiteConnectionInput): WebsiteConnection {
	const existing = input.id ? getWebsiteConnection(trimText(input.id, 80)) : null;
	const id = trimText(input.id, 80) || randomBytes(16).toString("hex");
	const siteUrl = safeUrl(input.site_url) || existing?.site_url || "";
	const apiBaseUrl = wordpressApiBase(siteUrl, input.api_base_url) || existing?.api_base_url || "";
	const suppliedSecret = trimText(input.application_password, 2000);
	const applicationPassword = suppliedSecret ? encryptSecret(suppliedSecret) : encryptSecret(getWebsiteConnectionStoredSecret(id));

	openWebsiteConnectionDb().prepare(`
		INSERT INTO website_connections (
			id, site_label, site_url, platform, api_base_url, username, auth_type, credential_name,
			application_password, status, can_publish_posts, can_publish_pages, notes,
			last_verified_at, last_verified_message, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			site_label = excluded.site_label,
			site_url = excluded.site_url,
			platform = excluded.platform,
			api_base_url = excluded.api_base_url,
			username = excluded.username,
			auth_type = excluded.auth_type,
			credential_name = excluded.credential_name,
			application_password = excluded.application_password,
			status = excluded.status,
			can_publish_posts = excluded.can_publish_posts,
			can_publish_pages = excluded.can_publish_pages,
			notes = excluded.notes,
			last_verified_at = excluded.last_verified_at,
			last_verified_message = excluded.last_verified_message,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		id,
		trimText(input.site_label, 160) || existing?.site_label || "WordPress site",
		siteUrl,
		normalizePlatform(input.platform || existing?.platform),
		apiBaseUrl,
		trimText(input.username, 240) || existing?.username || "",
		normalizeAuthType(input.auth_type || existing?.auth_type),
		trimText(input.credential_name, 180) || existing?.credential_name || "",
		applicationPassword,
		normalizeStatus(input.status || existing?.status),
		boolInt(input.can_publish_posts, existing?.can_publish_posts ?? 1),
		boolInt(input.can_publish_pages, existing?.can_publish_pages ?? 0),
		trimText(input.notes, 1000) || existing?.notes || "",
		trimText(input.last_verified_at, 40) || existing?.last_verified_at || "",
		trimText(input.last_verified_message, 1000) || existing?.last_verified_message || "",
	);

	const saved = getWebsiteConnection(id);
	if (!saved) throw new Error("Website connection could not be saved.");
	return saved;
}

export async function verifyWebsiteConnection(id: string): Promise<WebsiteConnection> {
	const connection = getWebsiteConnection(id);
	if (!connection) throw new Error("Website connection not found.");
	if (connection.platform !== "wordpress") throw new Error("Only WordPress verification is implemented.");
	if (!connection.api_base_url) throw new Error("Add a WordPress REST API URL first.");
	if (connection.auth_type === "wordpress_application_password" && (!connection.username || !connection.secret_present)) {
		throw new Error("Add a WordPress username and Application Password first.");
	}

	try {
		const headers: Record<string, string> = { Accept: "application/json" };
		if (connection.auth_type === "wordpress_application_password") {
			const secret = getWebsiteConnectionSecret(id);
			headers.Authorization = `Basic ${Buffer.from(`${connection.username}:${secret}`, "utf8").toString("base64")}`;
		}
		const response = await fetch(`${connection.api_base_url.replace(/\/+$/, "")}/wp/v2/users/me`, {
			headers,
			signal: AbortSignal.timeout(12000),
		});
		const data = (await response.json().catch(() => ({}))) as { name?: string; message?: string };
		if (!response.ok) throw new Error(data.message || `WordPress returned HTTP ${response.status}.`);
		const message = `Verified WordPress REST access${data.name ? ` as ${data.name}` : ""}.`;
		return saveWebsiteConnection({
			...connection,
			status: "verified",
			last_verified_at: nowSql(),
			last_verified_message: message,
		});
	} catch (error) {
		return saveWebsiteConnection({
			...connection,
			status: "failed",
			last_verified_at: nowSql(),
			last_verified_message: error instanceof Error ? error.message : "Website verification failed.",
		});
	}
}

export function deleteWebsiteConnection(id: string): boolean {
	const result = openWebsiteConnectionDb().prepare("DELETE FROM website_connections WHERE id = ?").run(trimText(id, 80));
	return result.changes > 0;
}
