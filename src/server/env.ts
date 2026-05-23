import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

type EnvValue = string | boolean | undefined;
type EnvBag = Record<string, EnvValue>;

const astroEnv = ((import.meta as unknown as { env?: EnvBag }).env ?? {}) as EnvBag;
let fileEnv: Record<string, string> | null = null;

function normalizeEnvValue(value: EnvValue): string {
	if (typeof value === "string") return value.trim();
	if (typeof value === "boolean") return value ? "true" : "false";
	return "";
}

function parseEnvFile(content: string): Record<string, string> {
	const values: Record<string, string> = {};
	for (const rawLine of content.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line || line.startsWith("#")) continue;
		const match = /^([\w.-]+)\s*=\s*(.*)$/.exec(line);
		if (!match) continue;
		let value = match[2].trim();
		if (
			(value.startsWith('"') && value.endsWith('"')) ||
			(value.startsWith("'") && value.endsWith("'"))
		) {
			value = value.slice(1, -1);
		}
		values[match[1]] = value;
	}
	return values;
}

function getFileEnv(): Record<string, string> {
	if (fileEnv) return fileEnv;

	fileEnv = {};
	for (const fileName of [".env", ".env.local", ".env.production"]) {
		const filePath = path.join(process.cwd(), fileName);
		if (!existsSync(filePath)) continue;
		Object.assign(fileEnv, parseEnvFile(readFileSync(filePath, "utf8")));
	}

	return fileEnv;
}

export function getServerEnv(name: string, fallback = ""): string {
	const processValue = normalizeEnvValue(process.env[name]);
	if (processValue) return processValue;

	const astroValue = normalizeEnvValue(astroEnv[name]);
	if (astroValue) return astroValue;

	const fileValue = normalizeEnvValue(getFileEnv()[name]);
	if (fileValue) return fileValue;

	return fallback;
}

export function getServerEnvAny(names: string[], fallback = ""): string {
	for (const name of names) {
		const value = getServerEnv(name);
		if (value) return value;
	}

	return fallback;
}

export function getScheduleTimezone(): string {
	return getServerEnvAny(["BDLP_TIMEZONE", "TZ"], "Africa/Johannesburg");
}

export function isProductionEnv(): boolean {
	return getServerEnv("NODE_ENV") === "production" || astroEnv.PROD === true;
}
