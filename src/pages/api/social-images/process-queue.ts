import type { APIRoute } from "astro";
import { jsonAccepted, jsonError, jsonOk } from "../../../server/api-response";
import { isAsyncRequest, trackSingletonRun } from "../../../server/async-route";
import { processQueuedCalendarImages, type SocialImageQueueRunResult } from "../../../server/social-image-db";

export const prerender = false;

let activeQueueRun: Promise<SocialImageQueueRunResult> | null = null;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as { limit?: unknown; includeFailed?: unknown; async?: unknown };
		if (isAsyncRequest(payload.async)) {
			if (!activeQueueRun) {
				const tracked = trackSingletonRun(
					activeQueueRun,
					() =>
						processQueuedCalendarImages({
							limit: Number(payload.limit) || undefined,
							includeFailed: payload.includeFailed !== false,
						}),
					() => {
						activeQueueRun = null;
					},
				);
				activeQueueRun = tracked.promise;
			}
			return jsonAccepted({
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
			});
		}

		const result = await processQueuedCalendarImages({
			limit: Number(payload.limit) || undefined,
			includeFailed: payload.includeFailed !== false,
		});
		return jsonOk({ result });
	} catch (error) {
		return jsonError(error, "Could not process image queue.", 500);
	}
};
