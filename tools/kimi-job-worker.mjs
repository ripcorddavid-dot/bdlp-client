import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const jobId = String(process.argv[2] || "").trim();

if (!jobId) {
	console.error("Missing Kimi job id.");
	process.exit(1);
}

const chunksDir = path.resolve("dist", "server", "chunks");
if (!existsSync(chunksDir)) {
	console.error(`Built server chunks are missing: ${chunksDir}`);
	process.exit(1);
}

const kimiChunk = readdirSync(chunksDir).find((file) => /^kimi-db_.*\.mjs$/.test(file));
if (!kimiChunk) {
	console.error("Could not find built kimi-db chunk. Run npm run build first.");
	process.exit(1);
}

try {
	const moduleUrl = pathToFileURL(path.join(chunksDir, kimiChunk)).href;
	const kimiDb = await import(moduleUrl);
	const runKimiJob = kimiDb.r || kimiDb.runKimiJob;
	if (typeof runKimiJob !== "function") {
		throw new Error("Built kimi-db chunk does not export runKimiJob.");
	}
	await runKimiJob(jobId);
	process.exit(0);
} catch (error) {
	console.error(error instanceof Error ? error.stack || error.message : String(error));
	process.exit(1);
}
