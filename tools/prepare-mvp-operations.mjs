import { createCipheriv, createHash, randomBytes, randomUUID, scryptSync } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

function parseEnvFile(filePath) {
	if (!existsSync(filePath)) return {};
	const values = {};
	for (const rawLine of readFileSync(filePath, "utf8").split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const match = /^([\w.-]+)\s*=\s*(.*)$/.exec(line);
		if (!match) continue;
		let value = match[2].trim();
		if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
			value = value.slice(1, -1);
		}
		values[match[1]] = value;
	}
	return values;
}

const fileEnv = {
	...parseEnvFile(path.resolve(".env")),
	...parseEnvFile(path.resolve(".env.local")),
	...parseEnvFile(path.resolve(".env.production")),
};

function env(name, fallback = "") {
	const value = process.env[name] ?? fileEnv[name];
	return String(value ?? fallback).trim();
}

function envAny(names, fallback = "") {
	for (const name of names) {
		const value = env(name);
		if (value) return value;
	}
	return fallback;
}

function boolEnv(name, fallback = false) {
	const value = env(name);
	if (!value) return fallback;
	return /^(1|true|yes|on)$/i.test(value);
}

function trim(value, maxLength, fallback = "") {
	return String(value || fallback).trim().slice(0, maxLength);
}

function nowSql() {
	return new Date().toISOString().slice(0, 19).replace("T", " ");
}

function passwordHash(password) {
	const salt = randomBytes(16).toString("hex");
	const hash = scryptSync(password, salt, 64).toString("hex");
	return `scrypt:${salt}:${hash}`;
}

function secretKey() {
	const secret = envAny(["BDLP_SECRET_KEY", "ASTRO_SECRET_KEY"]);
	return secret ? createHash("sha256").update(secret).digest() : null;
}

function encryptSecret(value) {
	if (!value || value.startsWith("bdlp:v1:")) return value;
	const key = secretKey();
	if (!key) return value;
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", key, iv);
	const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
	const tag = cipher.getAuthTag();
	return `bdlp:v1:${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function status(name, ok, message, extra = {}) {
	return { name, ok, message, ...extra };
}

const dbPath = path.resolve(env("BDLP_ASTRO_DB_PATH", "./data/bdlp.sqlite"));
mkdirSync(path.dirname(dbPath), { recursive: true });
const db = new DatabaseSync(dbPath);
db.exec("PRAGMA journal_mode = WAL;");
db.exec("PRAGMA foreign_keys = ON;");

function one(sql, ...params) {
	return db.prepare(sql).get(...params);
}

function all(sql, ...params) {
	return db.prepare(sql).all(...params);
}

function run(sql, ...params) {
	return db.prepare(sql).run(...params);
}

function tableColumns(table) {
	return new Set(all(`PRAGMA table_info(${table})`).map((column) => column.name));
}

function ensureColumn(table, name, definition) {
	const columns = tableColumns(table);
	if (!columns.has(name)) {
		db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${definition};`);
	}
}

function businessProfile() {
	return one("SELECT * FROM business_profiles WHERE id = 'default'") || { business_name: "BDLP" };
}

function normalizeUsername(value) {
	return trim(value, 80).toLowerCase().replace(/\s+/g, "-");
}

function ensureCoreTables() {
	db.exec(`
		CREATE TABLE IF NOT EXISTS users (
			id TEXT PRIMARY KEY,
			username TEXT NOT NULL DEFAULT '',
			email TEXT NOT NULL UNIQUE,
			name TEXT NOT NULL DEFAULT '',
			role TEXT NOT NULL DEFAULT 'administrator',
			password_hash TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

		CREATE UNIQUE INDEX IF NOT EXISTS users_username_idx
			ON users (username)
			WHERE username != '';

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

		CREATE TABLE IF NOT EXISTS newsletter_drafts (
			id TEXT PRIMARY KEY,
			title TEXT NOT NULL DEFAULT '',
			body TEXT NOT NULL DEFAULT '',
			status TEXT NOT NULL DEFAULT 'review',
			scheduled_at TEXT NOT NULL DEFAULT '',
			persona_id TEXT NOT NULL DEFAULT '',
			campaign TEXT NOT NULL DEFAULT '',
			ai_model TEXT NOT NULL DEFAULT 'astro:manual-newsletter-builder',
			newsletter_template_id TEXT NOT NULL DEFAULT '',
			builder_state TEXT,
			source_research_job_id TEXT NOT NULL DEFAULT '',
			source_references TEXT NOT NULL DEFAULT '',
			source_reference_data TEXT NOT NULL DEFAULT '',
			human_voice_score INTEGER NOT NULL DEFAULT 0,
			human_voice_warnings TEXT NOT NULL DEFAULT '',
			publish_readiness_score INTEGER NOT NULL DEFAULT 0,
			approval_warnings TEXT NOT NULL DEFAULT '',
			image_prompt TEXT NOT NULL DEFAULT '',
			image_media_asset_id TEXT NOT NULL DEFAULT '',
			image_url TEXT NOT NULL DEFAULT '',
			image_generation_status TEXT NOT NULL DEFAULT 'none',
			image_generation_error TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
		);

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
	`);

	for (const [name, definition] of [
		["email_from_name", "TEXT NOT NULL DEFAULT ''"],
		["email_from_address", "TEXT NOT NULL DEFAULT ''"],
		["imap_host", "TEXT NOT NULL DEFAULT ''"],
		["imap_port", "INTEGER NOT NULL DEFAULT 993"],
		["imap_secure", "INTEGER NOT NULL DEFAULT 1"],
		["imap_username", "TEXT NOT NULL DEFAULT ''"],
		["imap_password", "TEXT NOT NULL DEFAULT ''"],
		["imap_password_last_supplied_at", "TEXT NOT NULL DEFAULT ''"],
		["smtp_host", "TEXT NOT NULL DEFAULT ''"],
		["smtp_port", "INTEGER NOT NULL DEFAULT 465"],
		["smtp_secure", "INTEGER NOT NULL DEFAULT 1"],
		["smtp_username", "TEXT NOT NULL DEFAULT ''"],
		["smtp_password", "TEXT NOT NULL DEFAULT ''"],
		["smtp_password_last_supplied_at", "TEXT NOT NULL DEFAULT ''"],
	]) {
		ensureColumn("publisher_connections", name, definition);
	}

	for (const [name, definition] of [
		["source_reference_data", "TEXT NOT NULL DEFAULT ''"],
		["human_voice_score", "INTEGER NOT NULL DEFAULT 0"],
		["human_voice_warnings", "TEXT NOT NULL DEFAULT ''"],
		["publish_readiness_score", "INTEGER NOT NULL DEFAULT 0"],
		["approval_warnings", "TEXT NOT NULL DEFAULT ''"],
		["image_prompt", "TEXT NOT NULL DEFAULT ''"],
		["image_media_asset_id", "TEXT NOT NULL DEFAULT ''"],
		["image_url", "TEXT NOT NULL DEFAULT ''"],
		["image_generation_status", "TEXT NOT NULL DEFAULT 'none'"],
		["image_generation_error", "TEXT NOT NULL DEFAULT ''"],
	]) {
		ensureColumn("newsletter_drafts", name, definition);
	}
}

function subscriberSummary() {
	const rows = all("SELECT status, COUNT(*) AS count FROM newsletter_subscribers GROUP BY status");
	const summary = { total: 0, active: 0, paused: 0, unsubscribed: 0, sendable: 0, suppressed: 0 };
	for (const row of rows) {
		const count = Number(row.count) || 0;
		const rowStatus = ["active", "paused", "unsubscribed"].includes(row.status) ? row.status : "active";
		summary.total += count;
		summary[rowStatus] += count;
	}
	summary.sendable = summary.active;
	summary.suppressed = summary.paused + summary.unsubscribed;
	return summary;
}

function ensureSecondAdmin() {
	const users = all("SELECT id, username, email, role FROM users ORDER BY created_at ASC");
	const adminCount = users.filter((user) => user.role === "administrator").length;
	if (adminCount >= 2) {
		return status("second_admin", true, "At least two administrator accounts already exist.", { admin_count: adminCount });
	}

	const email = env("BDLP_ADMIN_EMAIL").toLowerCase();
	const password = env("BDLP_ADMIN_PASSWORD");
	if (!email || !password) {
		return status(
			"second_admin",
			false,
			"Set BDLP_ADMIN_EMAIL and BDLP_ADMIN_PASSWORD in .env, then rerun this command to add the backup administrator.",
			{ admin_count: adminCount },
		);
	}

	if (users.some((user) => user.email.toLowerCase() === email)) {
		return status("second_admin", true, "Backup administrator email already exists.", { admin_count: adminCount });
	}

	const username = normalizeUsername(env("BDLP_ADMIN_USERNAME") || email.split("@")[0]);
	if (!/^[a-z0-9][a-z0-9._-]{2,79}$/.test(username)) {
		return status("second_admin", false, "BDLP_ADMIN_USERNAME must be 3-80 lowercase letters, numbers, dots, dashes, or underscores.");
	}

	const duplicate = one("SELECT id FROM users WHERE username = ? OR email = ? LIMIT 1", username, email);
	if (duplicate) {
		return status("second_admin", false, "Backup administrator username or email already exists.");
	}

	const id = randomBytes(16).toString("hex");
	run(
		`INSERT INTO users (id, username, email, name, role, password_hash, created_at, updated_at)
		VALUES (?, ?, ?, ?, 'administrator', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
		id,
		username,
		email,
		trim(env("BDLP_ADMIN_NAME"), 120, "Backup Administrator"),
		passwordHash(password),
	);

	return status("second_admin", true, "Backup administrator created.", { user: { id, username, email } });
}

function ensureEmailConnection() {
	const profile = businessProfile();
	const existing = one("SELECT * FROM publisher_connections WHERE channel = 'email' ORDER BY updated_at DESC LIMIT 1");
	const smtpHost = env("BDLP_SMTP_HOST");
	const smtpPassword = env("BDLP_SMTP_PASSWORD");
	const imapPassword = env("BDLP_IMAP_PASSWORD");
	const fromAddress = env("BDLP_EMAIL_FROM_ADDRESS");
	const hasUsableSmtp = Boolean(smtpHost && smtpPassword && fromAddress);
	const id = existing?.id || "bedlampdm-email";
	const smtpSecret = smtpPassword ? encryptSecret(smtpPassword) : existing?.smtp_password || "";
	const imapSecret = imapPassword ? encryptSecret(imapPassword) : existing?.imap_password || "";

	run(
		`INSERT INTO publisher_connections (
			id, channel, account_label, login_identifier, connection_method, n8n_credential_name, status, notes,
			password_last_supplied_at, email_from_name, email_from_address, imap_host, imap_port, imap_secure,
			imap_username, imap_password, imap_password_last_supplied_at, smtp_host, smtp_port, smtp_secure,
			smtp_username, smtp_password, smtp_password_last_supplied_at, created_at, updated_at
		)
		VALUES (?, 'email', ?, ?, 'smtp_imap', '', ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			account_label = excluded.account_label,
			login_identifier = excluded.login_identifier,
			connection_method = excluded.connection_method,
			status = excluded.status,
			notes = excluded.notes,
			email_from_name = excluded.email_from_name,
			email_from_address = excluded.email_from_address,
			imap_host = excluded.imap_host,
			imap_port = excluded.imap_port,
			imap_secure = excluded.imap_secure,
			imap_username = excluded.imap_username,
			imap_password = excluded.imap_password,
			imap_password_last_supplied_at = excluded.imap_password_last_supplied_at,
			smtp_host = excluded.smtp_host,
			smtp_port = excluded.smtp_port,
			smtp_secure = excluded.smtp_secure,
			smtp_username = excluded.smtp_username,
			smtp_password = excluded.smtp_password,
			smtp_password_last_supplied_at = excluded.smtp_password_last_supplied_at,
			updated_at = CURRENT_TIMESTAMP`,
		id,
		existing?.account_label || `${profile.business_name || "BDLP"} Email`,
		env("BDLP_EMAIL_LOGIN") || existing?.login_identifier || fromAddress,
		hasUsableSmtp ? "ready" : existing?.status || "needs_login",
		existing?.notes || "Created by MVP operations preparation. Add SMTP/IMAP env values, then rerun to mark ready.",
		env("BDLP_EMAIL_FROM_NAME") || existing?.email_from_name || profile.business_name || "BDLP",
		fromAddress || existing?.email_from_address || "",
		env("BDLP_IMAP_HOST") || existing?.imap_host || "",
		Number(env("BDLP_IMAP_PORT") || existing?.imap_port || 993),
		boolEnv("BDLP_IMAP_SECURE", Number(existing?.imap_secure ?? 1) === 1) ? 1 : 0,
		env("BDLP_IMAP_USERNAME") || existing?.imap_username || env("BDLP_EMAIL_LOGIN"),
		imapSecret,
		imapPassword ? nowSql() : existing?.imap_password_last_supplied_at || "",
		smtpHost || existing?.smtp_host || "",
		Number(env("BDLP_SMTP_PORT") || existing?.smtp_port || 465),
		boolEnv("BDLP_SMTP_SECURE", Number(existing?.smtp_secure ?? 1) === 1) ? 1 : 0,
		env("BDLP_SMTP_USERNAME") || existing?.smtp_username || env("BDLP_EMAIL_LOGIN"),
		smtpSecret,
		smtpPassword ? nowSql() : existing?.smtp_password_last_supplied_at || "",
	);

	const saved = one("SELECT id, status FROM publisher_connections WHERE id = ?", id);
	return status(
		"email_connection",
		hasUsableSmtp,
		hasUsableSmtp
			? "Email connection was saved as ready from .env SMTP settings."
			: "Default email connection exists, but SMTP credentials are still needed before sending.",
		{ connection_id: saved.id, connection_status: saved.status },
	);
}

function newsletterBody(profile) {
	const business = profile.business_name || "BDLP";
	return `<!doctype html><html><body><div class="newsletter"><h1>${business} MVP Newsletter Draft</h1><p>This review draft is ready for editing once the email connection and subscriber list are configured.</p><h2>Main idea</h2><p>${profile.short_description || "Use this draft to turn approved business context into a useful client update."}</p><h2>Suggested next step</h2><p>Review the current blog drafts, choose one topic, and convert it into a practical newsletter with one clear call to action.</p></div></body></html>`;
}

function ensureNewsletterDraft() {
	const existing = one("SELECT COUNT(*) AS count FROM newsletter_drafts");
	if (Number(existing?.count) > 0) {
		return status("newsletter_draft", true, "Newsletter draft already exists.", { count: Number(existing.count) });
	}

	const profile = businessProfile();
	const id = randomUUID();
	const title = `${profile.business_name || "BDLP"} MVP Newsletter Draft`;
	run(
		`INSERT INTO newsletter_drafts (
			id, title, body, status, scheduled_at, persona_id, campaign, ai_model, newsletter_template_id, builder_state,
			source_research_job_id, source_references, source_reference_data, human_voice_score, human_voice_warnings,
			publish_readiness_score, approval_warnings, image_prompt, image_media_asset_id, image_url,
			image_generation_status, image_generation_error, created_at, updated_at
		)
		VALUES (?, ?, ?, 'review', '', '', 'MVP operations seed', 'astro:ops-prepare', '', ?, '', '', '', 0, '', 0, 'Review SMTP connection, subscribers, and copy before approval.', '', '', '', 'none', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`,
		id,
		title,
		newsletterBody(profile),
		JSON.stringify({ version: 1, source: "tools/prepare-mvp-operations.mjs" }),
	);

	return status("newsletter_draft", true, "Created a review-state newsletter draft.", { id, title });
}

async function ensureWordPressConnection() {
	const connection = one("SELECT * FROM website_connections WHERE id = 'bedlampdm-wordpress'");
	const username = envAny(["BDLP_WORDPRESS_USERNAME", "BDLP_WP_USERNAME"]);
	const applicationPassword = envAny(["BDLP_WORDPRESS_APPLICATION_PASSWORD", "BDLP_WP_APPLICATION_PASSWORD"]);

	if (!username || !applicationPassword) {
		return status(
			"wordpress_connection",
			false,
			"BedlampDM WordPress connection exists, but username/application password env values are needed before verification.",
			{ connection_status: connection?.status || "missing", secret_present: Boolean(connection?.application_password) },
		);
	}

	const encryptedPassword = encryptSecret(applicationPassword);
	run(
		`INSERT INTO website_connections (
			id, site_label, site_url, platform, api_base_url, username, auth_type, credential_name,
			application_password, status, can_publish_posts, can_publish_pages, notes, last_verified_at,
			last_verified_message, created_at, updated_at
		)
		VALUES ('bedlampdm-wordpress', 'BedlampDM WordPress', 'https://bedlampdm.com', 'wordpress', 'https://bedlampdm.com/wp-json', ?, 'wordpress_application_password', '', ?, 'needs_login', 1, 0, 'Saved from BDLP_WORDPRESS_USERNAME and BDLP_WORDPRESS_APPLICATION_PASSWORD.', '', '', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
		ON CONFLICT(id) DO UPDATE SET
			username = excluded.username,
			application_password = excluded.application_password,
			status = excluded.status,
			notes = excluded.notes,
			updated_at = CURRENT_TIMESTAMP`,
		username,
		encryptedPassword,
	);

	if (!boolEnv("BDLP_VERIFY_WORDPRESS_CONNECTION", true)) {
		return status("wordpress_connection", true, "WordPress credentials were saved; verification was skipped.", { connection_status: "needs_login" });
	}

	try {
		const response = await fetch("https://bedlampdm.com/wp-json/wp/v2/users/me", {
			headers: {
				Accept: "application/json",
				Authorization: `Basic ${Buffer.from(`${username}:${applicationPassword}`, "utf8").toString("base64")}`,
			},
			signal: AbortSignal.timeout(12000),
		});
		const data = await response.json().catch(() => ({}));
		if (!response.ok) throw new Error(data.message || `WordPress returned HTTP ${response.status}.`);
		const message = `Verified WordPress REST access${data.name ? ` as ${data.name}` : ""}.`;
		run(
			`UPDATE website_connections
			SET status = 'verified', last_verified_at = CURRENT_TIMESTAMP, last_verified_message = ?, updated_at = CURRENT_TIMESTAMP
			WHERE id = 'bedlampdm-wordpress'`,
			message,
		);
		return status("wordpress_connection", true, message, { connection_status: "verified" });
	} catch (error) {
		const message = error instanceof Error ? error.message : "Website verification failed.";
		run(
			`UPDATE website_connections
			SET status = 'failed', last_verified_at = CURRENT_TIMESTAMP, last_verified_message = ?, updated_at = CURRENT_TIMESTAMP
			WHERE id = 'bedlampdm-wordpress'`,
			message,
		);
		return status("wordpress_connection", false, message, { connection_status: "failed" });
	}
}

async function main() {
	ensureCoreTables();
	const results = [
		status("newsletter_subscriber_tables", true, "Newsletter subscriber tables are initialized.", subscriberSummary()),
		ensureEmailConnection(),
		ensureNewsletterDraft(),
		ensureSecondAdmin(),
		await ensureWordPressConnection(),
	];

	console.log(JSON.stringify({ ok: results.every((item) => item.ok), db_path: dbPath, results }, null, 2));
}

main()
	.catch((error) => {
		console.error(error instanceof Error ? error.stack || error.message : String(error));
		process.exit(1);
	})
	.finally(() => {
		db.close();
	});
