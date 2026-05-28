import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";
import { getCalendarItem } from "./content-calendar-db";
import { getServerEnv } from "./env";
import type { PublishSimulation } from "./publish-simulator";

type PublishPreflightRow = {
	id: string;
	item_id: string;
	ok: number;
	warnings_count: number;
	warnings_json: string;
	created_at: string;
};

let db: DatabaseSync | null = null;

function openPublishLockdownDb(): DatabaseSync {
	if (db) return db;
	const dbPath = getBusinessProfileDbPath();
	db = new DatabaseSync(dbPath);
	db.exec(`
		CREATE TABLE IF NOT EXISTS publish_preflight_checks (
			id TEXT PRIMARY KEY,
			item_id TEXT NOT NULL DEFAULT '',
			ok INTEGER NOT NULL DEFAULT 0,
			warnings_count INTEGER NOT NULL DEFAULT 0,
			warnings_json TEXT NOT NULL DEFAULT '[]',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);
		CREATE INDEX IF NOT EXISTS publish_preflight_item_idx
			ON publish_preflight_checks (item_id, created_at DESC);
	`);
	return db;
}

function boolEnv(name: string, fallback: boolean): boolean {
	const value = getServerEnv(name);
	if (!value) return fallback;
	return !/^(0|false|no|off)$/i.test(value);
}

function latestBackupAgeHours(): number {
	const dir = path.resolve(getServerEnv("BDLP_BACKUP_DIR", "./data/backups"));
	if (!existsSync(dir)) return Infinity;
	const latest = readdirSync(dir)
		.map((file) => path.join(dir, file))
		.filter((file) => statSync(file).isFile())
		.map((file) => statSync(file).mtimeMs)
		.sort((left, right) => right - left)[0];
	if (!latest) return Infinity;
	return (Date.now() - latest) / 36e5;
}

export function recordPublishPreflight(itemId: string, simulation: PublishSimulation): void {
	const warnings = simulation.warnings || [];
	openPublishLockdownDb().prepare(`
		INSERT INTO publish_preflight_checks (id, item_id, ok, warnings_count, warnings_json, created_at)
		VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(randomUUID(), itemId, warnings.length === 0 ? 1 : 0, warnings.length, JSON.stringify(warnings));
}

export function getLatestPublishPreflight(itemId: string): PublishPreflightRow | null {
	const row = openPublishLockdownDb()
		.prepare("SELECT * FROM publish_preflight_checks WHERE item_id = ? ORDER BY datetime(created_at) DESC, rowid DESC LIMIT 1")
		.get(String(itemId || "").trim()) as PublishPreflightRow | undefined;
	return row || null;
}

export function publishLockdownFailures(itemId: string): string[] {
	if (!boolEnv("BDLP_PUBLISH_LOCKDOWN", true)) return [];
	const item = getCalendarItem(itemId);
	if (!item) return ["Content item was not found."];
	const failures: string[] = [];
	if (!["approved", "sending", "failed"].includes(item.status)) failures.push("Item must be approved before live publishing or sending.");
	if ((item.approval_blocker_count || 0) > 0) failures.push("Approval blockers must be cleared before live publishing.");
	if ((item.publish_readiness_score || 0) > 0 && item.publish_readiness_score < 70) failures.push("Publish readiness score must be at least 70.");
	const preflight = getLatestPublishPreflight(itemId);
	if (!preflight) {
		failures.push("Run the Publish Simulator dry run before live publishing.");
	} else {
		const ageHours = (Date.now() - new Date(preflight.created_at.replace(" ", "T")).getTime()) / 36e5;
		if (ageHours > 2) failures.push("Publish Simulator dry run is older than 2 hours.");
		if (preflight.warnings_count > 0) failures.push("Publish Simulator warnings must be resolved before live publishing.");
	}
	const backupAge = latestBackupAgeHours();
	if (!Number.isFinite(backupAge)) failures.push("Run backup:data before live publishing.");
	else if (backupAge > 72) failures.push("Latest backup is older than 72 hours. Run backup:data first.");
	return failures;
}

export function assertPublishLockdownReady(itemId: string): void {
	const failures = publishLockdownFailures(itemId);
	if (failures.length) {
		throw new Error(`Publish pipeline lockdown blocked this action: ${failures.join(" ")}`);
	}
}
