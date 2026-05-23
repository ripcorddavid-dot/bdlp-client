import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { demoProfile, type BusinessProfile } from "../data/bdlp";
import { getServerEnv } from "./env";

const textFields = [
	"business_name",
	"short_description",
	"industry",
	"target_region",
	"offer_summary",
	"differentiation",
	"proof_assets",
	"market_position",
	"positioning_canvas",
	"business_goals",
	"ideal_customer_profile",
	"best_fit_customers",
	"acceptable_fit_customers",
	"bad_fit_customers",
	"must_have_signals",
	"nice_to_have_signals",
	"needs_review_signals",
	"buying_committee",
	"target_segments",
	"lead_search_territories",
	"lead_source_channels",
	"lead_signal_taxonomy",
	"buying_triggers",
	"qualification_rules",
	"disqualification_rules",
	"case_studies",
	"common_objections",
	"research_questions",
	"context_assumptions",
	"context_version_label",
	"brand_voice",
	"known_competitors",
	"brand_primary",
	"brand_secondary",
] as const satisfies ReadonlyArray<keyof BusinessProfile>;

const assetIdFields = ["logo_light_id", "logo_dark_id", "favicon_id"] as const satisfies ReadonlyArray<
	keyof BusinessProfile
>;

const dbPath = getServerEnv("BDLP_ASTRO_DB_PATH") || path.join(process.cwd(), "data", "bdlp.sqlite");

let db: DatabaseSync | null = null;

export function getBusinessProfileDbPath(): string {
	return dbPath;
}

function openDb(): DatabaseSync {
	if (db) return db;

	const dir = path.dirname(dbPath);
	if (!existsSync(dir)) {
		mkdirSync(dir, { recursive: true });
	}

	db = new DatabaseSync(dbPath);
	db.exec("PRAGMA journal_mode = WAL;");
	db.exec("PRAGMA foreign_keys = ON;");
	db.exec(`
		CREATE TABLE IF NOT EXISTS business_profiles (
			id TEXT PRIMARY KEY,
			business_name TEXT NOT NULL DEFAULT '',
			short_description TEXT NOT NULL DEFAULT '',
			industry TEXT NOT NULL DEFAULT '',
			target_region TEXT NOT NULL DEFAULT '',
			offer_summary TEXT NOT NULL DEFAULT '',
			differentiation TEXT NOT NULL DEFAULT '',
			proof_assets TEXT NOT NULL DEFAULT '',
			market_position TEXT NOT NULL DEFAULT '',
			positioning_canvas TEXT NOT NULL DEFAULT '',
			business_goals TEXT NOT NULL DEFAULT '',
			ideal_customer_profile TEXT NOT NULL DEFAULT '',
			best_fit_customers TEXT NOT NULL DEFAULT '',
			acceptable_fit_customers TEXT NOT NULL DEFAULT '',
			bad_fit_customers TEXT NOT NULL DEFAULT '',
			must_have_signals TEXT NOT NULL DEFAULT '',
			nice_to_have_signals TEXT NOT NULL DEFAULT '',
			needs_review_signals TEXT NOT NULL DEFAULT '',
			buying_committee TEXT NOT NULL DEFAULT '',
			target_segments TEXT NOT NULL DEFAULT '',
			lead_search_territories TEXT NOT NULL DEFAULT '',
			lead_source_channels TEXT NOT NULL DEFAULT '',
			lead_signal_taxonomy TEXT NOT NULL DEFAULT '',
			buying_triggers TEXT NOT NULL DEFAULT '',
			qualification_rules TEXT NOT NULL DEFAULT '',
			disqualification_rules TEXT NOT NULL DEFAULT '',
			case_studies TEXT NOT NULL DEFAULT '',
			common_objections TEXT NOT NULL DEFAULT '',
			research_questions TEXT NOT NULL DEFAULT '',
			context_assumptions TEXT NOT NULL DEFAULT '',
			context_version_label TEXT NOT NULL DEFAULT '',
			brand_voice TEXT NOT NULL DEFAULT '',
			known_competitors TEXT NOT NULL DEFAULT '',
			research_attachment_ids TEXT NOT NULL DEFAULT '[]',
			brand_primary TEXT NOT NULL DEFAULT '#179a55',
			brand_secondary TEXT NOT NULL DEFAULT '#0f3b49',
			logo_light_id TEXT NOT NULL DEFAULT '',
			logo_dark_id TEXT NOT NULL DEFAULT '',
			favicon_id TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);
	`);

	return db;
}

function normalizeColor(value: unknown, fallback: string): string {
	const raw = String(value || "").trim();
	return /^#[0-9a-f]{6}$/i.test(raw) ? raw : fallback;
}

export function sanitizeBusinessProfile(input: Partial<Record<keyof BusinessProfile, unknown>>): BusinessProfile {
	const profile: BusinessProfile = { ...demoProfile };

	for (const field of textFields) {
		profile[field] = String(input[field] ?? profile[field] ?? "").slice(0, 12000);
	}

	profile.brand_primary = normalizeColor(input.brand_primary, demoProfile.brand_primary);
	profile.brand_secondary = normalizeColor(input.brand_secondary, demoProfile.brand_secondary);

	for (const field of assetIdFields) {
		const value = String(input[field] ?? profile[field] ?? "").trim();
		profile[field] = value === "0" ? "" : value.slice(0, 120);
	}

	const rawAttachmentIds = input.research_attachment_ids;
	if (Array.isArray(rawAttachmentIds)) {
		profile.research_attachment_ids = rawAttachmentIds.map((value) => String(value || "").trim()).filter(Boolean);
	} else if (typeof rawAttachmentIds === "string") {
		let parsed: unknown = rawAttachmentIds.split(/[,|\n]/);
		if (rawAttachmentIds.trim().startsWith("[")) {
			try {
				parsed = JSON.parse(rawAttachmentIds || "[]");
			} catch {
				parsed = [];
			}
		}
		profile.research_attachment_ids = Array.isArray(parsed)
			? parsed.map((value) => String(value || "").trim()).filter(Boolean)
			: [];
	} else {
		profile.research_attachment_ids = [];
	}

	return profile;
}

export function getBusinessProfile(): BusinessProfile {
	const database = openDb();
	const row = database.prepare("SELECT * FROM business_profiles WHERE id = ?").get("default") as
		| (Record<string, unknown> & { research_attachment_ids?: string })
		| undefined;

	if (!row) {
		saveBusinessProfile(demoProfile);
		return demoProfile;
	}

	return sanitizeBusinessProfile({
		...row,
		research_attachment_ids: row.research_attachment_ids ? JSON.parse(row.research_attachment_ids) : [],
	});
}

export function saveBusinessProfile(input: Partial<Record<keyof BusinessProfile, unknown>>): BusinessProfile {
	const profile = sanitizeBusinessProfile(input);
	const database = openDb();
	const columns = [
		...textFields,
		"research_attachment_ids",
		...assetIdFields,
	] as const;
	const placeholders = columns.map(() => "?").join(", ");
	const updates = columns.map((column) => `${column} = excluded.${column}`).join(", ");
	const values = columns.map((column) => {
		if (column === "research_attachment_ids") return JSON.stringify(profile.research_attachment_ids);
		return profile[column];
	});

	database.prepare(`
		INSERT INTO business_profiles (id, ${columns.join(", ")}, created_at, updated_at)
		VALUES (?, ${placeholders}, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			${updates},
			updated_at = CURRENT_TIMESTAMP
	`).run("default", ...values);

	return profile;
}
