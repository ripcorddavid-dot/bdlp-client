import type { APIRoute } from "astro";
import { processQueuedCalendarImages } from "../../../server/social-image-db";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as { limit?: unknown; includeFailed?: unknown };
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
