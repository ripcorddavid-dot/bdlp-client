import type { APIRoute } from "astro";
import { getAiVideoJob, getAiVideoRenderStatus } from "../../../../server/ai-video-db";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
	const job = getAiVideoJob(params.id || "");
	if (!job) {
		return Response.json({ ok: false, message: "AI video job not found." }, { status: 404 });
	}

	return Response.json({
		ok: true,
		job,
		render: await getAiVideoRenderStatus(job.id).catch((error) => ({
			state: "unknown",
			outputs: [],
			message: error instanceof Error ? error.message : "Could not check render status.",
		})),
	});
};
