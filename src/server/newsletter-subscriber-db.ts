import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";

export type NewsletterSubscriberStatus = "active" | "paused" | "unsubscribed";

export type NewsletterSubscriber = {
	id: string;
	email: string;
	name: string;
	status: NewsletterSubscriberStatus;
	tags: string;
	notes: string;
	subscribed_at: string;
	unsubscribed_at: string;
	created_at: string;
	updated_at: string;
};

export type NewsletterSubscriberInput = {
	id?: unknown;
	email?: unknown;
	name?: unknown;
	status?: unknown;
	tags?: unknown;
	notes?: unknown;
};

export type NewsletterSubscriberSummary = {
	total: number;
	active: number;
	paused: number;
	unsubscribed: number;
	sendable: number;
	suppressed: number;
};

export type NewsletterSendEvent = {
	id: string;
	newsletter_id: string;
	subscriber_id: string;
	recipient_email: string;
	event_type: "test" | "sent" | "failed" | "suppressed";
	status: "success" | "failed";
	provider: string;
	message: string;
	created_at: string;
};

export type NewsletterSendEventInput = {
	newsletter_id?: unknown;
	subscriber_id?: unknown;
	recipient_email?: unknown;
	event_type?: unknown;
	status?: unknown;
	provider?: unknown;
	message?: unknown;
};

let db: DatabaseSync | null = null;

function openNewsletterSubscriberDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS newsletter_subscribers (
			id TEXT PRIMARY KEY,
			email TEXT NOT NULL UNIQUE,
			name TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'active',
			tags TEXT NOT NULL DEFAULT '',
			notes TEXT NOT NULL DEFAULT '',
			subscribed_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			unsubscribed_at TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS newsletter_subscribers_status_idx
			ON newsletter_subscribers (status);

		CREATE TABLE IF NOT EXISTS newsletter_send_events (
			id TEXT PRIMARY KEY,
			newsletter_id TEXT NOT NULL DEFAULT '',
			subscriber_id TEXT NOT NULL DEFAULT '',
			recipient_email TEXT NOT NULL DEFAULT '',
			event_type TEXT NOT NULL DEFAULT 'sent',
			status TEXT NOT NULL DEFAULT 'success',
			provider TEXT NOT NULL DEFAULT '',
			message TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE INDEX IF NOT EXISTS newsletter_send_events_newsletter_idx
			ON newsletter_send_events (newsletter_id, created_at DESC);

		CREATE INDEX IF NOT EXISTS newsletter_send_events_created_at_idx
			ON newsletter_send_events (created_at DESC);
	`);

	return db;
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function normalizeEmail(value: unknown): string {
	return trimText(value, 240).toLowerCase();
}

function normalizeStatus(value: unknown): NewsletterSubscriberStatus {
	const status = trimText(value, 40).toLowerCase();
	return ["active", "paused", "unsubscribed"].includes(status) ? (status as NewsletterSubscriberStatus) : "active";
}

function normalizeEventType(value: unknown): NewsletterSendEvent["event_type"] {
	const eventType = trimText(value, 40).toLowerCase();
	return ["test", "sent", "failed", "suppressed"].includes(eventType)
		? (eventType as NewsletterSendEvent["event_type"])
		: "sent";
}

function normalizeEventStatus(value: unknown): NewsletterSendEvent["status"] {
	return trimText(value, 40).toLowerCase() === "failed" ? "failed" : "success";
}

function validateEmail(email: string): void {
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid subscriber email address.");
}

export function getNewsletterSubscribers(limit = 100): NewsletterSubscriber[] {
	const rows = openNewsletterSubscriberDb()
		.prepare("SELECT * FROM newsletter_subscribers ORDER BY status ASC, lower(email) ASC LIMIT ?")
		.all(Math.max(1, Math.min(500, limit))) as NewsletterSubscriber[];

	return rows.map((row) => ({
		...row,
		status: normalizeStatus(row.status),
	}));
}

export function getActiveNewsletterSubscribers(limit = 1000): NewsletterSubscriber[] {
	const rows = openNewsletterSubscriberDb()
		.prepare("SELECT * FROM newsletter_subscribers WHERE status = 'active' ORDER BY lower(email) ASC LIMIT ?")
		.all(Math.max(1, Math.min(5000, limit))) as NewsletterSubscriber[];

	return rows.map((row) => ({
		...row,
		status: normalizeStatus(row.status),
	}));
}

export function getNewsletterSubscriber(id: string): NewsletterSubscriber | null {
	const row = openNewsletterSubscriberDb().prepare("SELECT * FROM newsletter_subscribers WHERE id = ?").get(trimText(id, 80)) as
		| NewsletterSubscriber
		| undefined;
	return row ? { ...row, status: normalizeStatus(row.status) } : null;
}

export function getNewsletterSubscriberSummary(): NewsletterSubscriberSummary {
	const rows = openNewsletterSubscriberDb()
		.prepare("SELECT status, COUNT(*) AS count FROM newsletter_subscribers GROUP BY status")
		.all() as Array<{ status: string; count: number }>;
	const summary: NewsletterSubscriberSummary = {
		total: 0,
		active: 0,
		paused: 0,
		unsubscribed: 0,
		sendable: 0,
		suppressed: 0,
	};
	for (const row of rows) {
		const count = Number(row.count) || 0;
		const status = normalizeStatus(row.status);
		summary.total += count;
		summary[status] += count;
	}
	summary.sendable = summary.active;
	summary.suppressed = summary.paused + summary.unsubscribed;
	return summary;
}

export function saveNewsletterSubscriber(input: NewsletterSubscriberInput): NewsletterSubscriber {
	const id = trimText(input.id, 80) || randomUUID();
	const email = normalizeEmail(input.email);
	validateEmail(email);
	const name = trimText(input.name, 140);
	const status = normalizeStatus(input.status);
	const tags = trimText(input.tags, 500);
	const notes = trimText(input.notes, 1000);

	openNewsletterSubscriberDb().prepare(`
		INSERT INTO newsletter_subscribers (
			id, email, name, status, tags, notes, subscribed_at, unsubscribed_at, created_at, updated_at
		)
		VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(email) DO UPDATE SET
			name = excluded.name,
			status = excluded.status,
			tags = excluded.tags,
			notes = excluded.notes,
			unsubscribed_at = CASE
				WHEN excluded.status = 'unsubscribed' AND newsletter_subscribers.unsubscribed_at = '' THEN CURRENT_TIMESTAMP
				WHEN excluded.status != 'unsubscribed' THEN ''
				ELSE newsletter_subscribers.unsubscribed_at
			END,
			updated_at = CURRENT_TIMESTAMP
	`).run(id, email, name, status, tags, notes, status === "unsubscribed" ? new Date().toISOString().slice(0, 19).replace("T", " ") : "");

	const saved = openNewsletterSubscriberDb().prepare("SELECT * FROM newsletter_subscribers WHERE email = ?").get(email) as
		| NewsletterSubscriber
		| undefined;
	if (!saved) throw new Error("Subscriber could not be saved.");
	return { ...saved, status: normalizeStatus(saved.status) };
}

export function updateNewsletterSubscriber(id: string, input: NewsletterSubscriberInput): NewsletterSubscriber {
	const existing = getNewsletterSubscriber(id);
	if (!existing) throw new Error("Subscriber not found.");
	const email = normalizeEmail(input.email ?? existing.email);
	validateEmail(email);
	const name = trimText(input.name ?? existing.name, 140);
	const status = normalizeStatus(input.status ?? existing.status);
	const tags = trimText(input.tags ?? existing.tags, 500);
	const notes = trimText(input.notes ?? existing.notes, 1000);
	const duplicate = openNewsletterSubscriberDb()
		.prepare("SELECT id FROM newsletter_subscribers WHERE email = ? AND id != ? LIMIT 1")
		.get(email, existing.id) as { id: string } | undefined;
	if (duplicate) throw new Error("Another subscriber already uses that email address.");

	openNewsletterSubscriberDb().prepare(`
		UPDATE newsletter_subscribers
		SET email = ?,
			name = ?,
			status = ?,
			tags = ?,
			notes = ?,
			unsubscribed_at = CASE
				WHEN ? = 'unsubscribed' AND unsubscribed_at = '' THEN CURRENT_TIMESTAMP
				WHEN ? != 'unsubscribed' THEN ''
				ELSE unsubscribed_at
			END,
			updated_at = CURRENT_TIMESTAMP
		WHERE id = ?
	`).run(email, name, status, tags, notes, status, status, existing.id);

	const saved = getNewsletterSubscriber(existing.id);
	if (!saved) throw new Error("Subscriber could not be updated.");
	return saved;
}

export function deleteNewsletterSubscriber(id: string): boolean {
	const result = openNewsletterSubscriberDb().prepare("DELETE FROM newsletter_subscribers WHERE id = ?").run(trimText(id, 80));
	return result.changes > 0;
}

export function recordNewsletterSendEvent(input: NewsletterSendEventInput): NewsletterSendEvent {
	const id = randomUUID();
	const event = {
		id,
		newsletter_id: trimText(input.newsletter_id, 80),
		subscriber_id: trimText(input.subscriber_id, 80),
		recipient_email: normalizeEmail(input.recipient_email),
		event_type: normalizeEventType(input.event_type),
		status: normalizeEventStatus(input.status),
		provider: trimText(input.provider, 80),
		message: trimText(input.message, 1000),
	};
	openNewsletterSubscriberDb().prepare(`
		INSERT INTO newsletter_send_events (
			id, newsletter_id, subscriber_id, recipient_email, event_type, status, provider, message, created_at
		)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(
		event.id,
		event.newsletter_id,
		event.subscriber_id,
		event.recipient_email,
		event.event_type,
		event.status,
		event.provider,
		event.message,
	);

	const saved = openNewsletterSubscriberDb().prepare("SELECT * FROM newsletter_send_events WHERE id = ?").get(id) as NewsletterSendEvent | undefined;
	if (!saved) throw new Error("Send event could not be recorded.");
	return saved;
}

export function getNewsletterSendEvents(limit = 30): NewsletterSendEvent[] {
	return openNewsletterSubscriberDb()
		.prepare("SELECT * FROM newsletter_send_events ORDER BY datetime(created_at) DESC, rowid DESC LIMIT ?")
		.all(Math.max(1, Math.min(200, limit))) as NewsletterSendEvent[];
}
