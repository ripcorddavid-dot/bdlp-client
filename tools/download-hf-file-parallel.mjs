import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, rmSync, statSync } from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const url = process.env.BDLP_DOWNLOAD_URL || "";
const output = process.env.BDLP_DOWNLOAD_OUT || "";
const label = process.env.BDLP_DOWNLOAD_LABEL || path.basename(output || url);
const concurrency = Math.max(1, Math.min(12, Number(process.env.BDLP_DOWNLOAD_CONCURRENCY || 8)));

if (!url || !output) {
	console.error("Missing BDLP_DOWNLOAD_URL or BDLP_DOWNLOAD_OUT.");
	process.exit(1);
}

process.env.HTTP_PROXY = "";
process.env.HTTPS_PROXY = "";
process.env.ALL_PROXY = "";

function gb(value) {
	return `${(value / 1_000_000_000).toFixed(2)} GB`;
}

async function fetchHead() {
	const response = await fetch(url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(120000) });
	if (!response.ok) throw new Error(`${label}: HEAD failed HTTP ${response.status}.`);
	const total = Number(response.headers.get("content-length") || "0");
	if (!Number.isFinite(total) || total <= 0) throw new Error(`${label}: could not read content length.`);
	return total;
}

async function downloadPart(part) {
	const partPath = `${output}.part${part.index}`;
	const existing = existsSync(partPath) ? statSync(partPath).size : 0;
	const expected = part.end - part.start + 1;
	if (existing === expected) return;
	if (existing > expected) rmSync(partPath, { force: true });

	const start = part.start + Math.min(existing, expected);
	const headers = { Range: `bytes=${start}-${part.end}` };
	const response = await fetch(url, { headers, redirect: "follow", signal: AbortSignal.timeout(3600000) });
	if (response.status !== 206 || !response.body) {
		const body = await response.text().catch(() => "");
		throw new Error(`${label} part ${part.index}: HTTP ${response.status}. ${body.slice(0, 160)}`);
	}
	await pipeline(Readable.fromWeb(response.body), createWriteStream(partPath, { flags: existing > 0 ? "a" : "w" }));
}

async function worker(parts, state) {
	for (;;) {
		const part = parts.shift();
		if (!part) return;
		await downloadPart(part);
		state.done += 1;
		console.log(`${label}: part ${part.index + 1}/${state.totalParts} complete`);
	}
}

async function combine(parts) {
	const finalPart = `${output}.part`;
	rmSync(finalPart, { force: true });
	for (const part of parts) {
		const partPath = `${output}.part${part.index}`;
		await pipeline(createReadStream(partPath), createWriteStream(finalPart, { flags: "a" }));
	}
	renameSync(finalPart, output);
	for (const part of parts) rmSync(`${output}.part${part.index}`, { force: true });
}

mkdirSync(path.dirname(output), { recursive: true });
if (existsSync(output)) {
	console.log(`${label}: already exists at ${output}`);
	process.exit(0);
}

const total = await fetchHead();
const partSize = Math.ceil(total / concurrency);
const parts = Array.from({ length: concurrency }, (_, index) => {
	const start = index * partSize;
	const end = Math.min(total - 1, start + partSize - 1);
	return { index, start, end };
}).filter((part) => part.start <= part.end);

console.log(`${label}: downloading ${gb(total)} in ${parts.length} parallel parts to ${output}`);
const started = Date.now();
const timer = setInterval(() => {
	const downloaded = parts.reduce((sum, part) => {
		const partPath = `${output}.part${part.index}`;
		return sum + (existsSync(partPath) ? statSync(partPath).size : 0);
	}, 0);
	const elapsed = Math.max(1, (Date.now() - started) / 1000);
	console.log(`${label}: ${(downloaded / total * 100).toFixed(1)}% ${gb(downloaded)} / ${gb(total)} at ${(downloaded / elapsed / 1_000_000).toFixed(2)} MB/s`);
}, 30000);

try {
	const queue = [...parts];
	await Promise.all(Array.from({ length: parts.length }, () => worker(queue, { done: 0, totalParts: parts.length })));
	clearInterval(timer);
	await combine(parts);
	console.log(`${label}: complete ${gb(total)}.`);
} catch (error) {
	clearInterval(timer);
	console.error(error instanceof Error ? error.message : String(error));
	process.exit(1);
}
