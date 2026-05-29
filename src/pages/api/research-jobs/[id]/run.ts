import type { APIRoute } from "astro";
import { jsonAccepted, jsonError, jsonOk } from "../../../../server/api-response";
import { isAsyncRequest, scheduleBackgroundRun, trackBackgroundRun } from "../../../../server/async-route";
import { getResearchJob, runResearchJob, type ResearchJob } from "../../../../server/research-db";

export const prerender = false;

const activeRuns = new Map<string, Promise<ResearchJob>>();

function jobSummary(job: ResearchJob) {
	return {
		id: job.id,
		title: job.title,
		status: job.status,
		progress: job.progress,
		stage: job.stage,
		method: job.method,
		error: job.error,
		created_at: job.created_at,
		updated_at: job.updated_at,
		completed_at: job.completed_at,
	};
}

export const POST: APIRoute = async ({ params, request }) => {
	try {
		const id = params.id || "";
		const payload = (await request.json().catch(() => ({}))) as { async?: unknown };
		if (isAsyncRequest(payload.async)) {
			const existing = getResearchJob(id);
			if (!existing) throw new Error("Research job not found.");
			if (existing.status === "running") {
				return jsonAccepted({ job: jobSummary(existing) });
			}
			if (!activeRuns.has(id)) {
				trackBackgroundRun(activeRuns, id, () => runResearchJob(id));
			}
			const queued = getResearchJob(id) || existing;
			return jsonAccepted({ job: jobSummary(queued) });
		}

		const job = await runResearchJob(id);
		return jsonOk({ job });
	} catch (error) {
		return jsonError(error, "Could not run research job.");
	}
};
