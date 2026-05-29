import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readdirSync } from "node:fs";
import path from "node:path";
import type { APIRoute } from "astro";
import { jsonAccepted, jsonError, jsonOk } from "../../../../../server/api-response";
import { isAsyncRequest, scheduleBackgroundRun, trackBackgroundRun } from "../../../../../server/async-route";
import { contextGateResponse, getAiContextReadiness } from "../../../../../server/context-readiness";
import { getKimiJob, runKimiJob } from "../../../../../server/kimi-db";

export const prerender = false;

const activeRuns = new Map<string, Promise<unknown>>();

function workerBuildReady(): boolean {
	const chunksDir = path.join(process.cwd(), "dist", "server", "chunks");
	if (!existsSync(chunksDir)) return false;
	return readdirSync(chunksDir).some((file) => /^kimi-db_.*\.mjs$/.test(file));
}

function startWorkerRun(id: string): boolean {
	const workerPath = path.join(process.cwd(), "tools", "kimi-job-worker.mjs");
	if (!existsSync(workerPath) || !workerBuildReady()) return false;
	const logDir = path.join(process.cwd(), "data", "logs");
	mkdirSync(logDir, { recursive: true });
	const stdout = openSync(path.join(logDir, "kimi-job-worker.out.log"), "a");
	const stderr = openSync(path.join(logDir, "kimi-job-worker.err.log"), "a");
	const child = spawn(process.execPath, [workerPath, id], {
		cwd: process.cwd(),
		env: process.env,
		detached: true,
		stdio: ["ignore", stdout, stderr],
		windowsHide: true,
	});
	child.unref();
	return true;
}

export const POST: APIRoute = async ({ params, request }) => {
	try {
		const existing = getKimiJob(params.id || "");
		if (existing && existing.kind !== "chat") {
			const gate = contextGateResponse(getAiContextReadiness());
			if (gate) return gate;
		}
		const payload = (await request.json().catch(() => ({}))) as { async?: unknown };
		if (isAsyncRequest(payload.async)) {
			const id = String(params.id || "");
			if (!id) return jsonError("Missing Kimi job id.", "Missing Kimi job id.");
			if (existing?.status === "running") {
				return jsonAccepted({ in_progress: true, job: existing });
			}
			const workerStarted = startWorkerRun(id);
			if (!workerStarted && !activeRuns.has(id)) {
				trackBackgroundRun(activeRuns, id, () =>
					runKimiJob(id).catch((error) => {
						console.error("Kimi async generation failed", error);
						throw error;
					}),
				);
			}
			return jsonAccepted({ in_progress: true, job: getKimiJob(id) });
		}
		const job = await runKimiJob(params.id || "");
		return jsonOk({ job });
	} catch (error) {
		return jsonError(error, "Could not run Kimi job.");
	}
};
