import type { APIRoute } from "astro";
import { getAiVideoJob, queueAiVideoTestRender, sendAiVideoJobToComfyUi } from "../../../../../server/ai-video-db";
import { isAiVideoGenerationPaused } from "../../../../../server/ai-video-stack";

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	try {
		if (isAiVideoGenerationPaused()) {
			return Response.json(
				{ ok: false, message: "Video generation is paused while text and image production are being refined." },
				{ status: 409 },
			);
		}
		const payload = (await request.json().catch(() => ({}))) as { send_to_comfyui?: unknown };
		const existing = getAiVideoJob(params.id || "");
		if (!existing) return Response.json({ ok: false, message: "AI video job not found." }, { status: 404 });

		if (payload.send_to_comfyui === true) {
			const job = await sendAiVideoJobToComfyUi(existing.id);
			return Response.json({
				ok: job.status === "sent_to_comfyui",
				job,
				message: job.status === "sent_to_comfyui"
					? "Bridge preview sent to ComfyUI."
					: job.error || "ComfyUI did not accept the workflow.",
			});
		}

		if ((payload as { render_test_video?: unknown }).render_test_video === true) {
			const job = await queueAiVideoTestRender(existing.id);
			return Response.json({
				ok: job.status === "render_queued",
				job,
				message: job.status === "render_queued"
					? "Wan2.2 test video render queued in ComfyUI. This can take several minutes on 8GB VRAM."
					: job.error || "ComfyUI did not accept the Wan2.2 render.",
			});
		}

		return Response.json({
			ok: true,
			job: existing,
			message: "Workflow preview is ready. Install/map the ComfyUI nodes before sending production jobs.",
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not run AI video job.",
			},
			{ status: 400 },
		);
	}
};
