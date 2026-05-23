import type { APIRoute } from "astro";
import { runResearchJob } from "../../../../server/research-db";

export const prerender = false;

export const POST: APIRoute = async ({ params }) => {
	try {
		const id = params.id || "";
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
