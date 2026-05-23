import type { APIRoute } from "astro";
import { verifyWebsiteConnection } from "../../../../server/website-connection-db";

export const prerender = false;

export const POST: APIRoute = async ({ params }) => {
	try {
		const connection = await verifyWebsiteConnection(params.id || "");
		const verified = connection.status === "verified" || connection.status === "ready";

		return Response.json(
			{
				ok: verified,
				connection,
				message: connection.last_verified_message || (verified ? "Website connection verified." : "Website verification failed."),
			},
			{ status: verified ? 200 : 409 },
		);
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Website verification failed.",
			},
			{ status: 400 },
		);
	}
};
