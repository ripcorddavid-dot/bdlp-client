import type { APIRoute } from "astro";
import {
	getWebsiteConnections,
	saveWebsiteConnection,
	type WebsiteConnectionInput,
} from "../../../server/website-connection-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		connections: getWebsiteConnections(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as WebsiteConnectionInput;
		const connection = saveWebsiteConnection(payload);

		return Response.json({
			ok: true,
			connection,
			connections: getWebsiteConnections(),
			message: "Website connection saved.",
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Website connection could not be saved.",
			},
			{ status: 400 },
		);
	}
};
