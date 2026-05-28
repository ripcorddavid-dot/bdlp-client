import type { APIRoute } from "astro";
import { processQueuedCalendarImages, type SocialImageQueueRunResult } from "../../../server/social-image-db";

export const prerender = false;

let activeQueueRun: Promise<SocialImageQueueRunResult> | null = null;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as { limit?: unknown; includeFailed?: unknown; async?: unknown };
		if (payload.async === true || payload.async === "1") {
			if (!activeQueueRun) {
				activeQueueRun = new Promise<SocialImageQueueRunResult>((resolve, reject) => {
					setTimeout(() => {
						processQueuedCalendarImages({
							limit: Number(payload.limit) || undefined,
							includeFailed: payload.includeFailed !== false,
						}).then(resolve, reject);
					}, 0);
				});
				activeQueueRun.catch(() => undefined).finally(() => {
					activeQueueRun = null;
				});
			}
			return Response.json({
				ok: true,
				accepted: true,
				result: {
					ok: true,
					attempted: 0,
					completed: 0,
					blocked: 0,
					failed: 0,
					skipped: 0,
					message: "Image queue processing started in the background.",
					results: [],
				},
			}, { status: 202 });
		}

		const result = await processQueuedCalendarImages({
			limit: Number(payload.limit) || undefined,
			includeFailed: payload.includeFailed !== false,
		});
		return Response.json({ ok: true, result });
	} catch (error) {
		return Response.json(
			{ ok: false, message: error instanceof Error ? error.message : "Could not process image queue." },
			{ status: 500 },
		);
	}
};
