import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync } from "node:fs";
import path from "node:path";
import type { APIRoute } from "astro";
import { contextGateResponse, getAiContextReadiness } from "../../../../../server/context-readiness";
import { getKimiJob, runKimiJob } from "../../../../../server/kimi-db";

export const prerender = false;

const activeRuns = new Map<string, Promise<unknown>>();

function startWorkerRun(id: string): boolean {
	const workerPath = path.join(process.cwd(), "tools", "kimi-job-worker.mjs");
	if (!existsSync(workerPath)) return false;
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
		if (payload.async === true) {
			const id = String(params.id || "");
			if (!id) return Response.json({ ok: false, message: "Missing Kimi job id." }, { status: 400 });
			if (existing?.status === "running") {
				return Response.json({
					ok: true,
					in_progress: true,
					job: existing,
				}, { status: 202 });
			}
			const workerStarted = startWorkerRun(id);
			if (!workerStarted && !activeRuns.has(id)) {
				const run = runKimiJob(id)
					.catch((error) => {
						console.error("Kimi async generation failed", error);
					})
					.finally(() => activeRuns.delete(id));
				activeRuns.set(id, run);
			}
			return Response.json({
				ok: true,
				in_progress: true,
				job: getKimiJob(id),
			}, { status: 202 });
		}
		const job = await runKimiJob(params.id || "");

		return Response.json({
			ok: true,
			job,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not run Kimi job.",
			},
			{ status: 400 },
		);
	}
};
