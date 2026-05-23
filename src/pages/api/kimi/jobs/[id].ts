import type { APIRoute } from "astro";
import { getKimiArtifactsForJob, getKimiJob } from "../../../../server/kimi-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const job = getKimiJob(params.id || "");

	if (!job) {
		return Response.json(
			{
				ok: false,
				message: "Kimi job not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		job,
		artifacts: getKimiArtifactsForJob(job.id),
	});
};
