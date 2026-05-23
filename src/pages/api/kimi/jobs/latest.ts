import type { APIRoute } from "astro";
import { getKimiArtifactsForJob, getLatestKimiJob } from "../../../../server/kimi-db";

export const prerender = false;

export const GET: APIRoute = () => {
	const job = getLatestKimiJob();

	return Response.json({
		ok: true,
		job,
		artifacts: job ? getKimiArtifactsForJob(job.id) : [],
	});
};
