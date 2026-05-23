import type { APIRoute } from "astro";
import { getResearchJob } from "../../../server/research-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const id = params.id || "";
	const job = getResearchJob(id);

	if (!job) {
		return Response.json(
			{
				ok: false,
				message: "Research job not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		job,
	});
};
