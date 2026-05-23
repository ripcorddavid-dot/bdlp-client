import type { APIRoute } from "astro";
import {
	authorizeAutomationRequest,
	markAutomationContent,
	recordAutomationRun,
} from "../../../../../server/automation-db";

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	const endpoint = "/api/n8n/content/:id/mark-published";
	const itemId = params.id || "";
	const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;

	if (!authorizeAutomationRequest(request)) {
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "forbidden",
			message: "Invalid automation token.",
		});

		return Response.json(
			{
				ok: false,
				message: "Invalid automation token.",
			},
			{ status: 403 },
		);
	}

	try {
		const result = markAutomationContent(itemId, "published", payload);
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "success",
			message: "Content item marked published.",
			request_payload: payload,
			response_payload: { status: result.item.status, event_id: result.event.id },
		});

		return Response.json({
			ok: true,
			...result,
		});
	} catch (error) {
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "failed",
			message: error instanceof Error ? error.message : "Could not mark content item published.",
			request_payload: payload,
		});

		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not mark content item published.",
			},
			{ status: 400 },
		);
	}
};
