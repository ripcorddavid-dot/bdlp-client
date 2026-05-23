import { createWriteStream, existsSync, mkdirSync, renameSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const url = process.env.BDLP_DOWNLOAD_URL || "";
const output = process.env.BDLP_DOWNLOAD_OUT || "";
const label = process.env.BDLP_DOWNLOAD_LABEL || path.basename(output || url);

if (!url || !output) {
	console.error("Missing BDLP_DOWNLOAD_URL or BDLP_DOWNLOAD_OUT.");
	process.exit(1);
}

process.env.HTTP_PROXY = "";
process.env.HTTPS_PROXY = "";
process.env.ALL_PROXY = "";

const dir = path.dirname(output);
mkdirSync(dir, { recursive: true });
const part = `${output}.part`;
const existing = existsSync(output) ? statSync(output).size : existsSync(part) ? statSync(part).size : 0;
const headers = existing > 0 ? { Range: `bytes=${existing}-` } : {};
let downloaded = existing;
const started = Date.now();
let lastLog = 0;

const response = await fetch(url, {
	headers,
	redirect: "follow",
	signal: AbortSignal.timeout(120000),
});

if (response.status === 416 && existsSync(part)) {
	renameSync(part, output);
	console.log(`${label}: already complete.`);
	process.exit(0);
}

if (!(response.ok || response.status === 206) || !response.body) {
	const body = await response.text().catch(() => "");
	throw new Error(`${label}: download failed HTTP ${response.status}. ${body.slice(0, 240)}`);
}

const totalHeader = response.headers.get("content-range")?.match(/\/(\d+)$/)?.[1] || response.headers.get("content-length") || "0";
const total = response.status === 206 ? Number(totalHeader) : Number(totalHeader) + existing;
const mode = response.status === 206 && existing > 0 ? "a" : "w";

console.log(`${label}: downloading to ${output}`);
console.log(`${label}: starting at ${(existing / 1_000_000_000).toFixed(2)} GB of ${(total / 1_000_000_000).toFixed(2)} GB`);

const source = Readable.fromWeb(response.body).on("data", (chunk) => {
	downloaded += chunk.length;
	const now = Date.now();
	if (now - lastLog > 30000) {
		lastLog = now;
		const elapsed = Math.max(1, (now - started) / 1000);
		const speed = (downloaded - existing) / elapsed / 1_000_000;
		const pct = total > 0 ? ` ${(downloaded / total * 100).toFixed(1)}%` : "";
		console.log(`${label}:${pct} ${(downloaded / 1_000_000_000).toFixed(2)} GB, ${speed.toFixed(2)} MB/s`);
	}
});

await pipeline(source, createWriteStream(part, { flags: mode }));
renameSync(part, output);
console.log(`${label}: complete (${(downloaded / 1_000_000_000).toFixed(2)} GB).`);
