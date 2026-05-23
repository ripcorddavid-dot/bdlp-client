import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { getBusinessProfileDbPath } from "./business-profile-db";

export const AUTH_COOKIE = "bdlp_session";
export const AUTH_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 14;

export type AuthUser = {
	id: string;
	username: string;
	email: string;
	name: string;
	role: "administrator" | "editor";
	created_at: string;
	updated_at: string;
};

type UserRow = AuthUser & {
	password_hash: string;
};

type SessionRow = {
	id: string;
	user_id: string;
	token_hash: string;
	expires_at: string;
	created_at: string;
};

type AuthInput = {
	username?: unknown;
	email?: unknown;
	name?: unknown;
	password?: unknown;
	role?: unknown;
};

type AuthUpdateInput = {
	username?: unknown;
	email?: unknown;
	name?: unknown;
	password?: unknown;
	role?: unknown;
};

let db: DatabaseSync | null = null;

function openAuthDb(): DatabaseSync {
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

		CREATE INDEX IF NOT EXISTS users_email_idx
			ON users (email);

		CREATE TABLE IF NOT EXISTS auth_sessions (
			id TEXT PRIMARY KEY,
			user_id TEXT NOT NULL,
			token_hash TEXT NOT NULL UNIQUE,
			expires_at TEXT NOT NULL DEFAULT '',
			created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
			FOREIGN KEY(user_id) REFERENCES users(id) ON DELETE CASCADE
		);

		CREATE INDEX IF NOT EXISTS auth_sessions_token_idx
			ON auth_sessions (token_hash);

		CREATE INDEX IF NOT EXISTS auth_sessions_expires_at_idx
			ON auth_sessions (expires_at);
	`);
	const columns = new Set((db.prepare("PRAGMA table_info(users)").all() as Array<{ name: string }>).map((column) => column.name));
	if (!columns.has("username")) {
		db.exec("ALTER TABLE users ADD COLUMN username TEXT NOT NULL DEFAULT '';");
		db.exec(`
			UPDATE users
			SET username = lower(replace(substr(email, 1, instr(email, '@') - 1), ' ', '-'))
			WHERE username = '';
		`);
		db.exec(`
			UPDATE users
			SET username = id
			WHERE username = '';
		`);
	}
	db.exec(`
		CREATE UNIQUE INDEX IF NOT EXISTS users_username_idx
			ON users (username)
			WHERE username != '';
	`);

	return db;
}

function nowSql(): string {
	const date = new Date();
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function expiresSql(days = 14): string {
	const date = new Date();
	date.setDate(date.getDate() + days);
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

function normalizeEmail(value: unknown): string {
	return String(value || "").trim().toLowerCase().slice(0, 240);
}

function normalizeUsername(value: unknown): string {
	return String(value || "")
		.trim()
		.toLowerCase()
		.replace(/\s+/g, "-")
		.slice(0, 80);
}

function validateUsername(username: string): void {
	if (!/^[a-z0-9][a-z0-9._-]{2,79}$/.test(username)) {
		throw new Error("Use a username with 3-80 lowercase letters, numbers, dots, dashes, or underscores.");
	}
}

function trimText(value: unknown, maxLength: number): string {
	return String(value || "").trim().slice(0, maxLength);
}

function normalizeRole(value: unknown): AuthUser["role"] {
	return String(value || "administrator").trim() === "editor" ? "editor" : "administrator";
}

function publicUser(row: UserRow): AuthUser {
	return {
		id: row.id,
		username: row.username,
		email: row.email,
		name: row.name,
		role: normalizeRole(row.role),
		created_at: row.created_at,
		updated_at: row.updated_at,
	};
}

function tokenHash(token: string): string {
	return scryptSync(token, "bdlp-session-token", 32).toString("hex");
}

function passwordHash(password: string): string {
	const salt = randomBytes(16).toString("hex");
	const hash = scryptSync(password, salt, 64).toString("hex");
	return `scrypt:${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
	const [method, salt, expectedHash] = storedHash.split(":");
	if (method !== "scrypt" || !salt || !expectedHash) return false;

	const actual = Buffer.from(scryptSync(password, salt, 64).toString("hex"), "hex");
	const expected = Buffer.from(expectedHash, "hex");
	if (actual.length !== expected.length) return false;
	return timingSafeEqual(actual, expected);
}

function randomId(): string {
	return randomBytes(16).toString("hex");
}

function cookieValue(request: Request, name: string): string {
	const cookies = request.headers.get("cookie") || "";
	for (const part of cookies.split(";")) {
		const [rawKey, ...rawValue] = part.trim().split("=");
		if (rawKey === name) return decodeURIComponent(rawValue.join("=") || "");
	}
	return "";
}

export function countUsers(): number {
	const row = openAuthDb().prepare("SELECT COUNT(*) AS count FROM users").get() as { count: number };
	return Number(row.count) || 0;
}

export function countAdministrators(): number {
	const row = openAuthDb().prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'administrator'").get() as { count: number };
	return Number(row.count) || 0;
}

export function hasUsers(): boolean {
	return countUsers() > 0;
}

export function listUsers(limit = 20): AuthUser[] {
	const rows = openAuthDb()
		.prepare("SELECT * FROM users ORDER BY datetime(created_at) ASC LIMIT ?")
		.all(Math.max(1, Math.min(50, limit))) as UserRow[];

	return rows.map(publicUser);
}

export function createUser(input: AuthInput): AuthUser {
	const email = normalizeEmail(input.email);
	const username = normalizeUsername(input.username || email.split("@")[0]);
	const password = String(input.password || "");
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
	validateUsername(username);
	if (password.length < 8) throw new Error("Use a password with at least 8 characters.");

	const id = randomId();
	const name = trimText(input.name, 120) || email.split("@")[0];
	const duplicate = openAuthDb()
		.prepare("SELECT id FROM users WHERE email = ? OR username = ? LIMIT 1")
		.get(email, username) as { id: string } | undefined;
	if (duplicate) throw new Error("Username or email is already in use.");

	openAuthDb().prepare(`
		INSERT INTO users (id, username, email, name, role, password_hash, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
	`).run(id, username, email, name, normalizeRole(input.role), passwordHash(password));

	const user = getUserById(id);
	if (!user) throw new Error("User could not be created.");
	return user;
}

export function getUserById(id: string): AuthUser | null {
	const row = openAuthDb().prepare("SELECT * FROM users WHERE id = ?").get(id) as UserRow | undefined;
	return row ? publicUser(row) : null;
}

export function updateUser(id: string, input: AuthUpdateInput): AuthUser {
	const cleanId = trimText(id, 80);
	const existing = openAuthDb().prepare("SELECT * FROM users WHERE id = ?").get(cleanId) as UserRow | undefined;
	if (!existing) throw new Error("User not found.");

	const username = normalizeUsername(input.username ?? existing.username);
	const email = normalizeEmail(input.email ?? existing.email);
	const name = trimText(input.name ?? existing.name, 120) || email.split("@")[0];
	const role = normalizeRole(input.role ?? existing.role);
	const password = String(input.password || "");

	validateUsername(username);
	if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
	if (password && password.length < 8) throw new Error("Use a password with at least 8 characters.");
	if (existing.role === "administrator" && role !== "administrator" && countAdministrators() <= 1) {
		throw new Error("Keep at least one administrator account.");
	}
	const duplicate = openAuthDb()
		.prepare("SELECT id FROM users WHERE (email = ? OR username = ?) AND id != ? LIMIT 1")
		.get(email, username, cleanId) as { id: string } | undefined;
	if (duplicate) throw new Error("Username or email is already in use.");

	const passwordSql = password ? ", password_hash = ?" : "";
	const params = password
		? [username, email, name, role, passwordHash(password), cleanId]
		: [username, email, name, role, cleanId];
	openAuthDb().prepare(`
		UPDATE users
		SET username = ?, email = ?, name = ?, role = ?${passwordSql}, updated_at = CURRENT_TIMESTAMP
		WHERE id = ?
	`).run(...params);

	const user = getUserById(cleanId);
	if (!user) throw new Error("User could not be updated.");
	return user;
}

export function deleteUser(id: string): void {
	const cleanId = trimText(id, 80);
	const existing = openAuthDb().prepare("SELECT * FROM users WHERE id = ?").get(cleanId) as UserRow | undefined;
	if (!existing) throw new Error("User not found.");
	if (countUsers() <= 1) throw new Error("Keep at least one user account.");
	if (existing.role === "administrator" && countAdministrators() <= 1) {
		throw new Error("Keep at least one administrator account.");
	}

	openAuthDb().prepare("DELETE FROM auth_sessions WHERE user_id = ?").run(cleanId);
	openAuthDb().prepare("DELETE FROM users WHERE id = ?").run(cleanId);
}

export function verifyUserLogin(loginInput: unknown, passwordInput: unknown): AuthUser {
	const login = String(loginInput || "").trim().toLowerCase();
	const password = String(passwordInput || "");
	const row = openAuthDb()
		.prepare("SELECT * FROM users WHERE email = ? OR username = ? LIMIT 1")
		.get(normalizeEmail(login), normalizeUsername(login)) as UserRow | undefined;
	if (!row || !verifyPassword(password, row.password_hash)) throw new Error("Invalid username, email, or password.");

	return publicUser(row);
}

export function createSession(userId: string): { token: string; user: AuthUser; expires_at: string } {
	const user = getUserById(userId);
	if (!user) throw new Error("User not found.");

	const token = randomBytes(32).toString("hex");
	const expires_at = expiresSql();
	openAuthDb().prepare(`
		INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at)
		VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)
	`).run(randomId(), user.id, tokenHash(token), expires_at);

	return { token, user, expires_at };
}

export function deleteSession(token: string): void {
	if (!token) return;
	openAuthDb().prepare("DELETE FROM auth_sessions WHERE token_hash = ?").run(tokenHash(token));
}

export function deleteExpiredSessions(): void {
	openAuthDb().prepare("DELETE FROM auth_sessions WHERE expires_at <= ?").run(nowSql());
}

export function getCurrentUser(request: Request): AuthUser | null {
	const token = cookieValue(request, AUTH_COOKIE);
	if (!token) return null;

	deleteExpiredSessions();
	const row = openAuthDb()
		.prepare(`
			SELECT users.*
			FROM auth_sessions
			INNER JOIN users ON users.id = auth_sessions.user_id
			WHERE auth_sessions.token_hash = ?
				AND auth_sessions.expires_at > ?
			LIMIT 1
		`)
		.get(tokenHash(token), nowSql()) as UserRow | undefined;

	return row ? publicUser(row) : null;
}
