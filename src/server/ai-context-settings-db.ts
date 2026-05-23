import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";

export type ContextSourceKey =
	| "business_context"
	| "website_context"
	| "research_brief"
	| "fresh_news"
	| "personas";

export type AiContextSettings = Record<ContextSourceKey, number> & {
	id: "default";
	updated_at: string;
};

export type AiContextSettingsInput = Partial<Record<ContextSourceKey, unknown>>;

const sourceKeys: ContextSourceKey[] = [
	"business_context",
	"website_context",
	"research_brief",
	"fresh_news",
	"personas",
];

const defaults: AiContextSettings = {
	id: "default",
	business_context: 35,
	website_context: 25,
	research_brief: 25,
	fresh_news: 15,
	personas: 25,
	updated_at: "",
};

let db: DatabaseSync | null = null;

function openSettingsDb(): DatabaseSync {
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
		CREATE TABLE IF NOT EXISTS ai_context_settings (
			id TEXT PRIMARY KEY,
			business_context INTEGER NOT NULL DEFAULT 35,
			website_context INTEGER NOT NULL DEFAULT 25,
			research_brief INTEGER NOT NULL DEFAULT 25,
			fresh_news INTEGER NOT NULL DEFAULT 15,
			personas INTEGER NOT NULL DEFAULT 25,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);
	`);

	return db;
}

function clampWeight(value: unknown, fallback: number): number {
	const parsed = Number(value);
	if (!Number.isFinite(parsed)) return fallback;
	return Math.max(0, Math.min(100, Math.round(parsed)));
}

function rowToSettings(row: Partial<Record<keyof AiContextSettings, unknown>> | undefined): AiContextSettings {
	const settings = { ...defaults };
	if (!row) return settings;

	for (const key of sourceKeys) {
		settings[key] = clampWeight(row[key], defaults[key]);
	}

	settings.updated_at = String(row.updated_at || "");
	return settings;
}

export function getAiContextSettings(): AiContextSettings {
	const database = openSettingsDb();
	const row = database.prepare("SELECT * FROM ai_context_settings WHERE id = 'default'").get() as
		| Partial<Record<keyof AiContextSettings, unknown>>
		| undefined;

	if (!row) return saveAiContextSettings(defaults);
	return rowToSettings(row);
}

export function saveAiContextSettings(input: AiContextSettingsInput): AiContextSettings {
	const existing = rowToSettings(input);
	const database = openSettingsDb();

	database.prepare(`
		INSERT INTO ai_context_settings (
			id,
			business_context,
			website_context,
			research_brief,
			fresh_news,
			personas,
			updated_at
		)
		VALUES ('default', ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			business_context = excluded.business_context,
			website_context = excluded.website_context,
			research_brief = excluded.research_brief,
			fresh_news = excluded.fresh_news,
			personas = excluded.personas,
			updated_at = CURRENT_TIMESTAMP
	`).run(
		existing.business_context,
		existing.website_context,
		existing.research_brief,
		existing.fresh_news,
		existing.personas,
	);

	const row = database.prepare("SELECT * FROM ai_context_settings WHERE id = 'default'").get() as
		| Partial<Record<keyof AiContextSettings, unknown>>
		| undefined;
	return rowToSettings(row);
}

export function contextSourceLabel(key: ContextSourceKey): string {
	const labels: Record<ContextSourceKey, string> = {
		business_context: "Business Context",
		website_context: "Website Context",
		research_brief: "Research Brief",
		fresh_news: "Fresh News",
		personas: "Persona",
	};
	return labels[key];
}

export function orderedContextSources(settings = getAiContextSettings()): ContextSourceKey[] {
	return [...sourceKeys].sort((left, right) => settings[right] - settings[left]);
}
