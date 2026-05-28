import type { APIRoute } from "astro";
import { authorizeAutomationRequest, recordAutomationRun } from "../../../../../server/automation-db";
import { getCurrentUser } from "../../../../../server/auth-db";
import { assertPublishLockdownReady } from "../../../../../server/publish-lockdown";
import { publishBlogToWordPress } from "../../../../../server/wordpress-publisher";

export const prerender = false;

export const POST: APIRoute = async ({ params, request, url }) => {
	const endpoint = "/api/wordpress/blogs/:id/publish";
	const itemId = String(params.id || "").trim();
	const authorizedByToken = authorizeAutomationRequest(request);
	const authorizedBySession = Boolean(getCurrentUser(request));

	if (!authorizedByToken && !authorizedBySession) {
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "forbidden",
			message: "WordPress publishing requires a signed-in user or valid automation token.",
		});

		return Response.json(
			{
				ok: false,
				message: "WordPress publishing requires a signed-in user or valid automation token.",
			},
			{ status: 403 },
		);
	}

	try {
		if (!itemId) return Response.json({ ok: false, message: "Missing blog draft id." }, { status: 400 });
		assertPublishLockdownReady(itemId);

		const payload = (await request.json().catch(() => ({}))) as {
			connection_id?: unknown;
			status?: unknown;
			force?: unknown;
		};
		const result = await publishBlogToWordPress(itemId, {
			...payload,
			origin: url.origin,
		});

		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "success",
			message: result.message,
			request_payload: {
				status: payload.status,
				force: payload.force,
				connection_id: payload.connection_id,
				authorized_by: authorizedByToken ? "automation_token" : "session",
			},
			response_payload: {
				wordpress_post_id: result.wordpress_post_id,
				url: result.url,
			},
		});

		return Response.json({ ok: true, result });
	} catch (error) {
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "failed",
			message: error instanceof Error ? error.message : "Could not publish blog to WordPress.",
		});

		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not publish blog to WordPress.",
			},
			{ status: 400 },
		);
	}
};
