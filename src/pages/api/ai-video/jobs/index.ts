import type { APIRoute } from "astro";
import { createAiVideoJob, getAiVideoJobs, type AiVideoJobInput } from "../../../../server/ai-video-db";
import { getAiVideoModelStatus, getAiVideoSourceStatus, getComfyUiHealth, isAiVideoGenerationPaused } from "../../../../server/ai-video-stack";

export const prerender = false;

export const GET: APIRoute = async () => {
	return Response.json({
		ok: true,
		jobs: getAiVideoJobs(),
		sources: getAiVideoSourceStatus(),
		models: getAiVideoModelStatus(),
		paused: isAiVideoGenerationPaused(),
		comfyui: await getComfyUiHealth(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		if (isAiVideoGenerationPaused()) {
			return Response.json(
				{ ok: false, message: "Video generation is paused while text and image production are being refined." },
				{ status: 409 },
			);
		}
		const payload = (await request.json().catch(() => ({}))) as AiVideoJobInput;
		const job = createAiVideoJob(payload);

		return Response.json({
			ok: true,
			job,
			message: "Prompt-to-video workflow preview created.",
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not create AI video workflow.",
			},
			{ status: 400 },
		);
	}
};
