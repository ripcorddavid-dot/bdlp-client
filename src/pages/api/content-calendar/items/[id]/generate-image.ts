import type { APIRoute } from "astro";
import { getCalendarItem } from "../../../../../server/content-calendar-db";
import { generateImageForCalendarItem } from "../../../../../server/social-image-db";

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	try {
		const id = String(params.id || "").trim();
		if (!id) return new Response(JSON.stringify({ ok: false, message: "Missing calendar item id." }), { status: 400 });

		const item = getCalendarItem(id);
		if (!item) return new Response(JSON.stringify({ ok: false, message: "Calendar item not found." }), { status: 404 });

		const payload = (await request.json().catch(() => ({}))) as { force?: unknown; prompt?: unknown };
		const result = await generateImageForCalendarItem(id, {
			prompt: payload.prompt,
			altText: item.title,
			force: payload.force,
		});

		const inProgress = result.status === "queued" || result.status === "running";
		return new Response(JSON.stringify({ ok: result.status === "complete", in_progress: inProgress, result }), {
			status: result.status === "complete" ? 200 : inProgress ? 202 : 409,
			headers: { "Content-Type": "application/json" },
		});
	} catch (error) {
		return new Response(
			JSON.stringify({ ok: false, message: error instanceof Error ? error.message : "Could not generate image." }),
			{ status: 500, headers: { "Content-Type": "application/json" } },
		);
	}
};
