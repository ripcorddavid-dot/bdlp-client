import type { APIRoute } from "astro";
import {
	automationNow,
	authorizeAutomationRequest,
	getDueAutomationContent,
	recordAutomationRun,
} from "../../../server/automation-db";

export const prerender = false;

export const GET: APIRoute = ({ request, url }) => {
	const endpoint = "/api/n8n/due-content";
	const limit = Number(url.searchParams.get("limit") || 10);

	if (!authorizeAutomationRequest(request)) {
		recordAutomationRun({
			endpoint,
			method: "GET",
			status: "forbidden",
			message: "Invalid automation token.",
			request_payload: { limit },
		});

		return Response.json(
			{
				ok: false,
				message: "Invalid automation token.",
			},
			{ status: 403 },
		);
	}

	const items = getDueAutomationContent(limit, url.origin);
	const responsePayload = {
		ok: true,
		now: automationNow(),
		count: items.length,
		items,
	};

	recordAutomationRun({
		endpoint,
		method: "GET",
		status: "success",
		message: `${items.length} due item(s) returned.`,
		request_payload: { limit },
		response_payload: { count: items.length },
	});

	return Response.json(responsePayload);
};
