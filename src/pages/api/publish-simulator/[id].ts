import type { APIRoute } from "astro";
import { authorizeAutomationRequest, recordAutomationRun } from "../../../server/automation-db";
import { getCurrentUser } from "../../../server/auth-db";
import { recordPublishPreflight } from "../../../server/publish-lockdown";
import { buildPublishSimulation } from "../../../server/publish-simulator";

export const prerender = false;

export const POST: APIRoute = async ({ params, request, url }) => {
	const endpoint = "/api/publish-simulator/:id";
	const itemId = String(params.id || "").trim();
	const authorizedByToken = authorizeAutomationRequest(request);
	const authorizedBySession = Boolean(getCurrentUser(request));

	if (!authorizedByToken && !authorizedBySession) {
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "forbidden",
			message: "Publish simulation requires a signed-in user or valid automation token.",
		});

		return Response.json(
			{
				ok: false,
				message: "Publish simulation requires a signed-in user or valid automation token.",
			},
			{ status: 403 },
		);
	}

	try {
		if (!itemId) return Response.json({ ok: false, message: "Missing content item id." }, { status: 400 });
		const payload = (await request.json().catch(() => ({}))) as {
			connection_id?: unknown;
			status?: unknown;
			force?: unknown;
		};
		const simulation = buildPublishSimulation(itemId, {
			...payload,
			origin: url.origin,
		});
		recordPublishPreflight(itemId, simulation);

		return Response.json({ ok: true, simulation });
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not simulate publish path.",
			},
			{ status: 400 },
		);
	}
};
