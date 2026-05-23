import type { APIRoute } from "astro";
import {
	deletePublisherConnection,
	getPublisherConnection,
	getPublisherConnections,
	savePublisherConnection,
	type PublisherConnectionInput,
} from "../../../server/automation-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const connection = getPublisherConnection(params.id || "");
	if (!connection) return Response.json({ ok: false, message: "Connection not found." }, { status: 404 });

	return Response.json({
		ok: true,
		connection,
	});
};

export const PATCH: APIRoute = async ({ params, request }) => {
	try {
		const existing = getPublisherConnection(params.id || "");
		if (!existing) return Response.json({ ok: false, message: "Connection not found." }, { status: 404 });
		const payload = (await request.json().catch(() => ({}))) as PublisherConnectionInput;
		const connection = savePublisherConnection({ ...existing, ...payload, id: existing.id });

		return Response.json({
			ok: true,
			connection,
			connections: getPublisherConnections(),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Connection could not be updated.",
			},
			{ status: 400 },
		);
	}
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deletePublisherConnection(params.id || ""),
		connections: getPublisherConnections(),
	});
};
