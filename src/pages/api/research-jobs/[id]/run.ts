import type { APIRoute } from "astro";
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
		if (payload.async === true || payload.async === "1") {
			const existing = getResearchJob(id);
			if (!existing) throw new Error("Research job not found.");
			if (existing.status === "running") {
				return Response.json(
					{
						ok: true,
						accepted: true,
						job: jobSummary(existing),
					},
					{ status: 202 },
				);
			}
			if (!activeRuns.has(id)) {
				const run = new Promise<ResearchJob>((resolve, reject) => {
					setTimeout(() => {
						runResearchJob(id).then(resolve, reject);
					}, 0);
				});
				activeRuns.set(id, run);
				run.catch(() => undefined).finally(() => activeRuns.delete(id));
			}
			const queued = getResearchJob(id) || existing;
			return Response.json(
				{
					ok: true,
					accepted: true,
					job: jobSummary(queued),
				},
				{ status: 202 },
			);
		}

		const job = await runResearchJob(id);

		return Response.json({
			ok: true,
			job,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not run research job.",
			},
			{ status: 400 },
		);
	}
};
