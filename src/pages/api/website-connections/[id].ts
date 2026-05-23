import type { APIRoute } from "astro";
import {
	deleteWebsiteConnection,
	getWebsiteConnection,
	getWebsiteConnections,
	saveWebsiteConnection,
	type WebsiteConnectionInput,
} from "../../../server/website-connection-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const connection = getWebsiteConnection(params.id || "");
	if (!connection) return Response.json({ ok: false, message: "Website connection not found." }, { status: 404 });

	return Response.json({
		ok: true,
		connection,
	});
};

export const PATCH: APIRoute = async ({ params, request }) => {
	try {
		const existing = getWebsiteConnection(params.id || "");
		if (!existing) return Response.json({ ok: false, message: "Website connection not found." }, { status: 404 });
		const payload = (await request.json().catch(() => ({}))) as WebsiteConnectionInput;
		const connection = saveWebsiteConnection({ ...existing, ...payload, id: existing.id });

		return Response.json({
			ok: true,
			connection,
			connections: getWebsiteConnections(),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Website connection could not be updated.",
			},
			{ status: 400 },
		);
	}
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteWebsiteConnection(params.id || ""),
		connections: getWebsiteConnections(),
	});
};
