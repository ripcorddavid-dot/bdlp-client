import type { APIRoute } from "astro";
import { getCalendarItem } from "../../../../../server/content-calendar-db";
import { buildMarketingImageWorkflowForCalendarItem } from "../../../../../server/marketing-image-agents";

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
	try {
		const id = String(params.id || "").trim();
		if (!id) return new Response(JSON.stringify({ ok: false, message: "Missing calendar item id." }), { status: 400 });

		const item = getCalendarItem(id);
		if (!item) return new Response(JSON.stringify({ ok: false, message: "Calendar item not found." }), { status: 404 });

		const workflow = buildMarketingImageWorkflowForCalendarItem(item);
		return new Response(JSON.stringify({ ok: true, workflow }), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	} catch (error) {
		return new Response(
			JSON.stringify({ ok: false, message: error instanceof Error ? error.message : "Could not build image plan." }),
			{ status: 500, headers: { "Content-Type": "application/json" } },
		);
	}
};
