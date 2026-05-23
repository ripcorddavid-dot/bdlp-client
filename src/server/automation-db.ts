import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";
import { getServerEnvAny } from "./env";
import {
	getCalendarItem,
	getCalendarItems,
	type ContentCalendarItem,
	type ContentChannel,
	type ContentStatus,
} from "./content-calendar-db";
import { updateSocialContentItemStatus } from "./content-item-db";
import { updateNewsletterDraftStatus } from "./newsletter-db";
import { getNewsletterSubscriberSummary } from "./newsletter-subscriber-db";
import { updateBlogDraftStatus } from "./blog-db";
import { getWebsiteConnections } from "./website-connection-db";

export type AutomationRun = {
	id: string;
	endpoint: string;
	method: string;
	item_id: string;
	status: "success" | "forbidden" | "failed";
	message: string;
	request_payload: Record<string, unknown>;
	response_payload: Record<string, unknown>;
	created_at: string;
};

export type PublishEvent = {
	id: string;
	item_id: string;
	channel: ContentChannel;
	previous_status: ContentStatus;
	next_status: ContentStatus;
	event_type: "claimed" | "published" | "failed";
	provider: string;
	external_id: string;
	result_url: string;
	message: string;
	payload: Record<string, unknown>;
	created_at: string;
};

export type AutomationContentItem = ContentCalendarItem & {
	callback_urls: {
		mark_sending: string;
		mark_published: string;
		mark_failed: string;
	};
	publishing_connection?: {
		id: string;
		channel: PublisherConnection["channel"] | "website";
		account_label: string;
		connection_method: string;
		n8n_credential_name: string;
		status: string;
	};
	email_transport?: {
		connection_id: string;
		credentials_url: string;
		from_name: string;
		from_address: string;
		smtp_host: string;
		smtp_port: number;
		smtp_secure: number;
		smtp_username: string;
		smtp_secret_present: boolean;
		imap_host: string;
		imap_port: number;
		imap_secure: number;
		imap_username: string;
		imap_secret_present: boolean;
		recipient_count: number;
		suppressed_count: number;
	};
	blog_seo?: {
		seo_title: string;
		meta_description: string;
		slug: string;
		natural_keywords: string;
		excerpt: string;
		source_references: string;
		publish_readiness_score: number;
		approval_warnings: string;
	};
	email_package?: {
		subject: string;
		preheader: string;
		html: string;
		image_url: string;
		source_research_job_id: string;
	};
	website_package?: {
		platform: "wordpress";
		connection_label: string;
		api_base_url: string;
		status: string;
		can_publish_posts: number;
	};
};

function textExcerpt(value: string, maxLength: number): string {
	return String(value || "")
		.replace(/<style[\s\S]*?<\/style>/gi, " ")
		.replace(/<script[\s\S]*?<\/script>/gi, " ")
		.replace(/<[^>]+>/g, " ")
		.replace(/&nbsp;/gi, " ")
		.replace(/&amp;/gi, "&")
		.replace(/&quot;/gi, "\"")
		.replace(/&#039;/gi, "'")
		.replace(/\s+/g, " ")
		.trim()
		.slice(0, maxLength);
}

export type AutomationSummary = {
	token_ready: boolean;
	total: number;
	approved: number;
	due_now: number;
	sending: number;
	published: number;
	failed: number;
	recent_runs: AutomationRun[];
	recent_events: PublishEvent[];
};

export type PublisherConnection = {
	id: string;
	channel: "email" | "linkedin" | "x" | "threads";
	account_label: string;
	login_identifier: string;
	connection_method: "n8n_credential" | "browser_session" | "manual" | "smtp_imap";
	n8n_credential_name: string;
	status: "needs_login" | "n8n_ready" | "ready" | "failed";
	notes: string;
	password_last_supplied_at: string;
	email_from_name: string;
	email_from_address: string;
	imap_host: string;
	imap_port: number;
	imap_secure: number;
	imap_username: string;
	imap_secret_present: boolean;
	imap_password_last_supplied_at: string;
	smtp_host: string;
	smtp_port: number;
	smtp_secure: number;
	smtp_username: string;
	smtp_secret_present: boolean;
	smtp_password_last_supplied_at: string;
	created_at: string;
	updated_at: string;
};

export type PublisherConnectionInput = {
	id?: unknown;
	channel?: unknown;
	account_label?: unknown;
	login_identifier?: unknown;
	connection_method?: unknown;
	n8n_credential_name?: unknown;
	status?: unknown;
	notes?: unknown;
	password?: unknown;
	email_from_name?: unknown;
	email_from_address?: unknown;
	imap_host?: unknown;
	imap_port?: unknown;
	imap_secure?: unknown;
	imap_username?: unknown;
	imap_password?: unknown;
	smtp_host?: unknown;
	smtp_port?: unknown;
	smtp_secure?: unknown;
	smtp_username?: unknown;
	smtp_password?: unknown;
};

type AutomationRunRow = Omit<AutomationRun, "request_payload" | "response_payload"> & {
	request_payload: string | null;
	response_payload: string | null;
};

type PublishEventRow = Omit<PublishEvent, "payload"> & {
	payload: string | null;
};

type PublisherConnectionRow = Omit<PublisherConnection, "imap_secret_present" | "smtp_secret_present"> & {
	imap_password: string;
	smtp_password: string;
};

type AutomationStatus = AutomationRun["status"];
type PublishStatus = "sending" | "published" | "failed";

let db: DatabaseSync | null = null;
const encryptedSecretPrefix = "bdlp:v1:";

function openAutomationDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS automation_settings (
			key TEXT PRIMARY KEY,
			value TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE TABLE IF NOT EXISTS automation_runs (
			id TEXT PRIMARY KEY,
			endpoint TEXT NOT NULL DEFAULT '',
			method TEXT NOT NULL DEFAULT '',
			item_id TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'success',
			message TEXT NOT NULL DEFAULT '',
			request_payload TEXT,
			response_payload TEXT,
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS automation_runs_created_at_idx
			ON automation_runs (created_at DESC);

		CREATE TABLE IF NOT EXISTS publish_events (
			id TEXT PRIMARY KEY,
			item_id TEXT NOT NULL DEFAULT '',
			channel TEXT NOT NULL DEFAULT 'newsletter',
			previous_status TEXT NOT NULL DEFAULT '',
			next_status TEXT NOT NULL DEFAULT '',
			event_type TEXT NOT NULL DEFAULT '',
			provider TEXT NOT NULL DEFAULT '',
			external_id TEXT NOT NULL DEFAULT '',
			result_url TEXT NOT NULL DEFAULT '',
			message TEXT NOT NULL DEFAULT '',
			payload TEXT,
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS publish_events_item_id_idx
			ON publish_events (item_id);

		CREATE INDEX IF NOT EXISTS publish_events_created_at_idx
			ON publish_events (created_at DESC);

		CREATE TABLE IF NOT EXISTS publisher_connections (
			id TEXT PRIMARY KEY,
			channel TEXT NOT NULL DEFAULT 'linkedin',
			account_label TEXT NOT NULL DEFAULT '',
			login_identifier TEXT NOT NULL DEFAULT '',
			connection_method TEXT NOT NULL DEFAULT 'n8n_credential',
			n8n_credential_name TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'needs_login',
			notes TEXT NOT NULL DEFAULT '',
			password_last_supplied_at TEXT NOT NULL DEFAULT '',
			email_from_name TEXT NOT NULL DEFAULT '',
			email_from_address TEXT NOT NULL DEFAULT '',
			imap_host TEXT NOT NULL DEFAULT '',
			imap_port INTEGER NOT NULL DEFAULT 993,
			imap_secure INTEGER NOT NULL DEFAULT 1,
			imap_username TEXT NOT NULL DEFAULT '',
			imap_password TEXT NOT NULL DEFAULT '',
			imap_password_last_supplied_at TEXT NOT NULL DEFAULT '',
			smtp_host TEXT NOT NULL DEFAULT '',
			smtp_port INTEGER NOT NULL DEFAULT 465,
			smtp_secure INTEGER NOT NULL DEFAULT 1,
			smtp_username TEXT NOT NULL DEFAULT '',
			smtp_password TEXT NOT NULL DEFAULT '',
			smtp_password_last_supplied_at TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS publisher_connections_channel_idx
			ON publisher_connections (channel, status);
	`);
	const connectionColumns = new Set((db.prepare("PRAGMA table_info(publisher_connections)").all() as Array<{ name: string }>).map((column) => column.name));
	const addConnectionColumn = (name: string, definition: string) => {
		if (!connectionColumns.has(name)) db.exec(`ALTER TABLE publisher_connections ADD COLUMN ${name} ${definition};`);
	};
	addConnectionColumn("email_from_name", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("email_from_address", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("imap_host", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("imap_port", "INTEGER NOT NULL DEFAULT 993");
	addConnectionColumn("imap_secure", "INTEGER NOT NULL DEFAULT 1");
	addConnectionColumn("imap_username", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("imap_password", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("imap_password_last_supplied_at", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("smtp_host", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("smtp_port", "INTEGER NOT NULL DEFAULT 465");
	addConnectionColumn("smtp_secure", "INTEGER NOT NULL DEFAULT 1");
	addConnectionColumn("smtp_username", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("smtp_password", "TEXT NOT NULL DEFAULT ''");
	addConnectionColumn("smtp_password_last_supplied_at", "TEXT NOT NULL DEFAULT ''");

	return db;
}

function parseJson<T>(value: string | null | undefined, fallback: T): T {
	if (!value) return fallback;

	try {
		return JSON.parse(value) as T;
	} catch {
		return fallback;
	}
}

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function boolInt(value: unknown, fallback: number): number {
	const raw = String(value ?? "").trim().toLowerCase();
	if (!raw) return fallback;
	return ["1", "true", "yes", "on", "secure"].includes(raw) ? 1 : 0;
}

function normalizePort(value: unknown, fallback: number): number {
	const port = Number(value);
	return Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback;
}

function safeUrl(value: unknown): string {
	const raw = trimText(value, 1000);
	if (!raw) return "";

	try {
		const url = new URL(raw);
		return /^https?:$/i.test(url.protocol) ? url.toString() : "";
	} catch {
		return "";
	}
}

function normalizePublishStatus(value: unknown): PublishStatus {
	const status = String(value || "").trim();
	return ["sending", "published", "failed"].includes(status) ? (status as PublishStatus) : "sending";
}

function normalizePublisherChannel(value: unknown): PublisherConnection["channel"] {
	const channel = trimText(value, 40).toLowerCase();
	return ["email", "linkedin", "x", "threads"].includes(channel) ? (channel as PublisherConnection["channel"]) : "linkedin";
}

function normalizeConnectionMethod(value: unknown): PublisherConnection["connection_method"] {
	const method = trimText(value, 40).toLowerCase();
	return ["n8n_credential", "browser_session", "manual", "smtp_imap"].includes(method)
		? (method as PublisherConnection["connection_method"])
		: "n8n_credential";
}

function normalizeConnectionStatus(value: unknown): PublisherConnection["status"] {
	const status = trimText(value, 40).toLowerCase();
	return ["needs_login", "n8n_ready", "ready", "failed"].includes(status)
		? (status as PublisherConnection["status"])
		: "needs_login";
}

function connectionFromRow(row: PublisherConnectionRow): PublisherConnection {
	const { imap_password, smtp_password, ...publicRow } = row;
	return {
		...publicRow,
		channel: normalizePublisherChannel(row.channel),
		connection_method: normalizeConnectionMethod(row.connection_method),
		status: normalizeConnectionStatus(row.status),
		imap_port: normalizePort(row.imap_port, 993),
		imap_secure: boolInt(row.imap_secure, 1),
		imap_secret_present: Boolean(imap_password),
		smtp_port: normalizePort(row.smtp_port, 465),
		smtp_secure: boolInt(row.smtp_secure, 1),
		smtp_secret_present: Boolean(smtp_password),
	};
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
	if (!key) throw new Error("BDLP_SECRET_KEY is required to read encrypted email credentials.");

	const [ivText, tagText, encryptedText] = value.slice(encryptedSecretPrefix.length).split(".");
	const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
	decipher.setAuthTag(Buffer.from(tagText, "base64url"));
	return Buffer.concat([
		decipher.update(Buffer.from(encryptedText, "base64url")),
		decipher.final(),
	]).toString("utf8");
}

function runFromRow(row: AutomationRunRow): AutomationRun {
	return {
		...row,
		status: ["success", "forbidden", "failed"].includes(row.status) ? row.status : "failed",
		request_payload: parseJson<Record<string, unknown>>(row.request_payload, {}),
		response_payload: parseJson<Record<string, unknown>>(row.response_payload, {}),
	};
}

function eventFromRow(row: PublishEventRow): PublishEvent {
	const nextStatus = ["draft", "review", "approved", "sending", "published", "failed"].includes(row.next_status)
		? (row.next_status as ContentStatus)
		: "failed";
	const previousStatus = ["draft", "review", "approved", "sending", "published", "failed"].includes(row.previous_status)
		? (row.previous_status as ContentStatus)
		: "draft";
	const eventType = ["claimed", "published", "failed"].includes(row.event_type)
		? (row.event_type as PublishEvent["event_type"])
		: "failed";
	const channel = ["x", "linkedin", "threads", "newsletter", "blog"].includes(row.channel)
		? (row.channel as ContentChannel)
		: "newsletter";

	return {
		...row,
		channel,
		previous_status: previousStatus,
		next_status: nextStatus,
		event_type: eventType,
		payload: parseJson<Record<string, unknown>>(row.payload, {}),
	};
}

function setting(key: string): string {
	const row = openAutomationDb().prepare("SELECT value FROM automation_settings WHERE key = ?").get(key) as
		| { value: string }
		| undefined;
	return row?.value || "";
}

function setSetting(key: string, value: string): void {
	openAutomationDb().prepare(`
		INSERT INTO automation_settings (key, value, created_at, updated_at)
		VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(key) DO UPDATE SET
			value = excluded.value,
			updated_at = CURRENT_TIMESTAMP
	`).run(key, value);
}

function constantTimeEqual(left: string, right: string): boolean {
	const leftBuffer = Buffer.from(left);
	const rightBuffer = Buffer.from(right);
	if (leftBuffer.length !== rightBuffer.length) return false;
	return timingSafeEqual(leftBuffer, rightBuffer);
}

function endpointBase(origin = ""): string {
	return origin.replace(/\/+$/, "") || "http://127.0.0.1:4321";
}

export function getAutomationToken(): string {
	const envToken = getServerEnvAny(["BDLP_N8N_TOKEN", "N8N_TOKEN"]);
	if (envToken) return envToken;

	const existing = setting("n8n_token");
	if (existing) return existing;

	const token = randomBytes(24).toString("hex");
	setSetting("n8n_token", token);
	return token;
}

export function authorizeAutomationRequest(request: Request): boolean {
	const expected = getAutomationToken();
	const headerToken = request.headers.get("x-bdlp-token") || "";
	const authHeader = request.headers.get("authorization") || "";
	const bearerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : "";
	const provided = headerToken || bearerToken;

	return Boolean(expected && provided && constantTimeEqual(expected, provided));
}

export function recordAutomationRun(input: {
	endpoint: string;
	method: string;
	item_id?: string;
	status: AutomationStatus;
	message?: string;
	request_payload?: Record<string, unknown>;
	response_payload?: Record<string, unknown>;
}): AutomationRun {
	const id = randomBytes(16).toString("hex");

	openAutomationDb().prepare(`
		INSERT INTO automation_runs (
			id,
			endpoint,
			method,
			item_id,
			status,
			message,
			request_payload,
			response_payload,
			created_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(
		id,
		trimText(input.endpoint, 240),
		trimText(input.method, 20),
		trimText(input.item_id, 80),
		input.status,
		trimText(input.message, 500),
		JSON.stringify(input.request_payload || {}),
		JSON.stringify(input.response_payload || {}),
	);

	const row = openAutomationDb().prepare("SELECT * FROM automation_runs WHERE id = ?").get(id) as
		| AutomationRunRow
		| undefined;
	if (!row) throw new Error("Automation run could not be recorded.");
	return runFromRow(row);
}

export function getRecentAutomationRuns(limit = 10): AutomationRun[] {
	const rows = openAutomationDb()
		.prepare("SELECT * FROM automation_runs ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(50, limit))) as AutomationRunRow[];

	return rows.map(runFromRow);
}

export function getRecentPublishEvents(limit = 10): PublishEvent[] {
	const rows = openAutomationDb()
		.prepare("SELECT * FROM publish_events ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(50, limit))) as PublishEventRow[];

	return rows.map(eventFromRow);
}

function insertPublishEvent(input: {
	item_id: string;
	channel: ContentChannel;
	previous_status: ContentStatus;
	next_status: ContentStatus;
	event_type: PublishEvent["event_type"];
	provider?: string;
	external_id?: string;
	result_url?: string;
	message?: string;
	payload?: Record<string, unknown>;
}): PublishEvent {
	const id = randomBytes(16).toString("hex");

	openAutomationDb().prepare(`
		INSERT INTO publish_events (
			id,
			item_id,
			channel,
			previous_status,
			next_status,
			event_type,
			provider,
			external_id,
			result_url,
			message,
			payload,
			created_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(
		id,
		input.item_id,
		input.channel,
		input.previous_status,
		input.next_status,
		input.event_type,
		trimText(input.provider, 120),
		trimText(input.external_id, 240),
		safeUrl(input.result_url),
		trimText(input.message, 1000),
		JSON.stringify(input.payload || {}),
	);

	const row = openAutomationDb().prepare("SELECT * FROM publish_events WHERE id = ?").get(id) as
		| PublishEventRow
		| undefined;
	if (!row) throw new Error("Publish event could not be recorded.");
	return eventFromRow(row);
}

export function getDueAutomationContent(limit = 10, origin = ""): AutomationContentItem[] {
	const now = nowSql();
	const items = getCalendarItems(300)
		.filter((item) => item.status === "approved" && item.scheduled_at && item.scheduled_at <= now)
		.sort((left, right) => left.scheduled_at.localeCompare(right.scheduled_at))
		.slice(0, Math.max(1, Math.min(50, limit)))
		.map(calendarToAutomationItem(origin));

	return items;
}

function calendarToAutomationItem(origin: string): (item: ContentCalendarItem) => AutomationContentItem {
	const base = endpointBase(origin);

	return (item) => {
		const subscriberSummary = item.channel === "newsletter" ? getNewsletterSubscriberSummary() : null;
		const connection = item.channel === "blog"
			? null
			: getPublisherConnections(50).find((entry) => entry.channel === (item.channel === "newsletter" ? "email" : item.channel) && ["ready", "n8n_ready"].includes(entry.status));
		const websiteConnection = item.channel === "blog"
			? getWebsiteConnections(20).find((entry) => entry.platform === "wordpress" && ["ready", "verified"].includes(entry.status) && entry.can_publish_posts)
			: null;
		return {
			...item,
			callback_urls: {
				mark_sending: `${base}/api/n8n/content/${encodeURIComponent(item.id)}/mark-sending`,
				mark_published: `${base}/api/n8n/content/${encodeURIComponent(item.id)}/mark-published`,
				mark_failed: `${base}/api/n8n/content/${encodeURIComponent(item.id)}/mark-failed`,
			},
			publishing_connection: connection
				? {
					id: connection.id,
					channel: connection.channel,
					account_label: connection.account_label,
					connection_method: connection.connection_method,
					n8n_credential_name: connection.n8n_credential_name,
					status: connection.status,
				}
				: undefined,
			email_transport: item.channel === "newsletter" && connection?.channel === "email"
				? {
					connection_id: connection.id,
					credentials_url: `${base}/api/n8n/email-connections/${encodeURIComponent(connection.id)}`,
					from_name: connection.email_from_name,
					from_address: connection.email_from_address,
					smtp_host: connection.smtp_host,
					smtp_port: connection.smtp_port,
					smtp_secure: connection.smtp_secure,
					smtp_username: connection.smtp_username,
					smtp_secret_present: connection.smtp_secret_present,
					imap_host: connection.imap_host,
					imap_port: connection.imap_port,
					imap_secure: connection.imap_secure,
					imap_username: connection.imap_username,
					imap_secret_present: connection.imap_secret_present,
					recipient_count: subscriberSummary?.sendable ?? 0,
					suppressed_count: subscriberSummary?.suppressed ?? 0,
				}
				: undefined,
			blog_seo: item.channel === "blog"
				? {
					seo_title: item.seo_title || item.title,
					meta_description: item.meta_description || item.preview_text,
					slug: item.slug || "",
					natural_keywords: item.natural_keywords || "",
					excerpt: item.excerpt || item.preview_text,
					source_references: item.source_references || "",
					publish_readiness_score: item.publish_readiness_score || 0,
					approval_warnings: item.approval_warnings || "",
				}
				: undefined,
			email_package: item.channel === "newsletter"
				? {
					subject: item.title,
					preheader: item.preview_text || textExcerpt(item.body, 180),
					html: item.body,
					image_url: item.image_url,
					source_research_job_id: item.source_research_job_id,
				}
				: undefined,
			website_package: websiteConnection
				? {
					platform: "wordpress",
					connection_label: websiteConnection.site_label,
					api_base_url: websiteConnection.api_base_url,
					status: websiteConnection.status,
					can_publish_posts: websiteConnection.can_publish_posts,
				}
				: undefined,
		};
	};
}

export function markAutomationContent(
	id: string,
	status: PublishStatus,
	payload: Record<string, unknown> = {},
): { item: AutomationContentItem; event: PublishEvent } {
	const nextStatus = normalizePublishStatus(status);
	const existing = getCalendarItem(id);
	if (!existing) throw new Error("Content item not found.");

	const updated = existing.channel === "newsletter"
		? getCalendarItem(updateNewsletterDraftStatus(id, nextStatus).id)
		: existing.channel === "blog"
			? getCalendarItem(updateBlogDraftStatus(id, nextStatus, payload).id)
			: getCalendarItem(updateSocialContentItemStatus(id, nextStatus, payload).id);
	if (!updated) throw new Error("Content item was not updated.");

	const event = insertPublishEvent({
		item_id: id,
		channel: existing.channel,
		previous_status: existing.status,
		next_status: updated.status,
		event_type: nextStatus === "sending" ? "claimed" : nextStatus,
		provider: payload.provider,
		external_id: payload.external_id || payload.message_id || payload.post_id,
		result_url: payload.result_url || payload.url,
		message: payload.message || payload.error || payload.note,
		payload,
	});

	return {
		item: calendarToAutomationItem("")(updated),
		event,
	};
}

export function getAutomationSummary(): AutomationSummary {
	const items = getCalendarItems(300);
	const dueNow = getDueAutomationContent(50).length;

	return {
		token_ready: Boolean(getAutomationToken()),
		total: items.length,
		approved: items.filter((item) => item.status === "approved").length,
		due_now: dueNow,
		sending: items.filter((item) => item.status === "sending").length,
		published: items.filter((item) => item.status === "published").length,
		failed: items.filter((item) => item.status === "failed").length,
		recent_runs: getRecentAutomationRuns(8),
		recent_events: getRecentPublishEvents(8),
	};
}

export function getPublisherConnections(limit = 50): PublisherConnection[] {
	const rows = openAutomationDb()
		.prepare("SELECT * FROM publisher_connections ORDER BY channel ASC, datetime(updated_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(100, limit))) as PublisherConnectionRow[];

	return rows.map(connectionFromRow);
}

export function getPublisherConnection(id: string): PublisherConnection | null {
	const row = openAutomationDb().prepare("SELECT * FROM publisher_connections WHERE id = ?").get(trimText(id, 80)) as
		| PublisherConnectionRow
		| undefined;
	return row ? connectionFromRow(row) : null;
}

export function getPublisherConnectionSecret(id: string, kind: "imap" | "smtp"): string {
	const column = kind === "imap" ? "imap_password" : "smtp_password";
	const row = openAutomationDb()
		.prepare(`SELECT ${column} AS secret FROM publisher_connections WHERE id = ? AND channel = 'email'`)
		.get(trimText(id, 80)) as { secret: string } | undefined;
	return row?.secret ? decryptSecret(row.secret) : "";
}

export function savePublisherConnection(input: PublisherConnectionInput): PublisherConnection {
	const id = trimText(input.id, 80) || randomBytes(16).toString("hex");
	const channel = normalizePublisherChannel(input.channel);
	const accountLabel = trimText(input.account_label, 160) || channel;
	const loginIdentifier = trimText(input.login_identifier, 240);
	const connectionMethod = normalizeConnectionMethod(input.connection_method);
	const credentialName = trimText(input.n8n_credential_name, 180);
	const status = normalizeConnectionStatus(input.status);
	const notes = trimText(input.notes, 1000);
	const passwordSuppliedAt = trimText(input.password, 1000) ? nowSql() : "";
	const emailFromName = trimText(input.email_from_name, 180);
	const emailFromAddress = trimText(input.email_from_address, 240);
	const imapHost = trimText(input.imap_host, 240);
	const imapPort = normalizePort(input.imap_port, 993);
	const imapSecure = boolInt(input.imap_secure, 1);
	const imapUsername = trimText(input.imap_username, 240) || loginIdentifier;
	const imapPassword = trimText(input.imap_password, 2000);
	const imapPasswordSuppliedAt = imapPassword ? nowSql() : "";
	const smtpHost = trimText(input.smtp_host, 240);
	const smtpPort = normalizePort(input.smtp_port, 465);
	const smtpSecure = boolInt(input.smtp_secure, 1);
	const smtpUsername = trimText(input.smtp_username, 240) || loginIdentifier;
	const smtpPassword = trimText(input.smtp_password, 2000);
	const smtpPasswordSuppliedAt = smtpPassword ? nowSql() : "";

	openAutomationDb().prepare(`
		INSERT INTO publisher_connections (
			id,
			channel,
			account_label,
			login_identifier,
			connection_method,
			n8n_credential_name,
			status,
			notes,
			password_last_supplied_at,
			email_from_name,
			email_from_address,
			imap_host,
			imap_port,
			imap_secure,
			imap_username,
			imap_password,
			imap_password_last_supplied_at,
			smtp_host,
			smtp_port,
			smtp_secure,
			smtp_username,
			smtp_password,
			smtp_password_last_supplied_at,
			created_at,
			updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			channel = excluded.channel,
			account_label = excluded.account_label,
			login_identifier = excluded.login_identifier,
			connection_method = excluded.connection_method,
			n8n_credential_name = excluded.n8n_credential_name,
			status = excluded.status,
			notes = excluded.notes,
			password_last_supplied_at = CASE
				WHEN excluded.password_last_supplied_at != '' THEN excluded.password_last_supplied_at
				ELSE publisher_connections.password_last_supplied_at
			END,
			email_from_name = excluded.email_from_name,
			email_from_address = excluded.email_from_address,
			imap_host = excluded.imap_host,
			imap_port = excluded.imap_port,
			imap_secure = excluded.imap_secure,
			imap_username = excluded.imap_username,
			imap_password = CASE
				WHEN excluded.imap_password != '' THEN excluded.imap_password
				ELSE publisher_connections.imap_password
			END,
			imap_password_last_supplied_at = CASE
				WHEN excluded.imap_password_last_supplied_at != '' THEN excluded.imap_password_last_supplied_at
				ELSE publisher_connections.imap_password_last_supplied_at
			END,
			smtp_host = excluded.smtp_host,
			smtp_port = excluded.smtp_port,
			smtp_secure = excluded.smtp_secure,
			smtp_username = excluded.smtp_username,
			smtp_password = CASE
				WHEN excluded.smtp_password != '' THEN excluded.smtp_password
				ELSE publisher_connections.smtp_password
			END,
			smtp_password_last_supplied_at = CASE
				WHEN excluded.smtp_password_last_supplied_at != '' THEN excluded.smtp_password_last_supplied_at
				ELSE publisher_connections.smtp_password_last_supplied_at
			END,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		id,
		channel,
		accountLabel,
		loginIdentifier,
		connectionMethod,
		credentialName,
		status,
		notes,
		passwordSuppliedAt,
		emailFromName,
		emailFromAddress,
		imapHost,
		imapPort,
		imapSecure,
		imapUsername,
		encryptSecret(imapPassword),
		imapPasswordSuppliedAt,
		smtpHost,
		smtpPort,
		smtpSecure,
		smtpUsername,
		encryptSecret(smtpPassword),
		smtpPasswordSuppliedAt,
	);

	const saved = getPublisherConnection(id);
	if (!saved) throw new Error("Connection could not be saved.");
	return saved;
}

export function deletePublisherConnection(id: string): boolean {
	const result = openAutomationDb().prepare("DELETE FROM publisher_connections WHERE id = ?").run(trimText(id, 80));
	return result.changes > 0;
}

export function automationNow(): string {
	return nowSql();
}
