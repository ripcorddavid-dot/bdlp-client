import type { APIRoute } from "astro";
import { getKimiArtifactsForJob, getKimiJob } from "../../../../server/kimi-db";

export const prerender = false;

export const GET: APIRoute = ({ params, url }) => {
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

	const summaryOnly = url.searchParams.get("summary") === "1";
	return Response.json(summaryOnly
		? {
			ok: true,
			job,
		}
		: {
			ok: true,
			job,
			artifacts: getKimiArtifactsForJob(job.id),
		});
};
