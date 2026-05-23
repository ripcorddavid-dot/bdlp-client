import type { APIRoute } from "astro";
import {
	getPublisherConnections,
	savePublisherConnection,
	type PublisherConnectionInput,
} from "../../../server/automation-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		connections: getPublisherConnections(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as PublisherConnectionInput;
		const connection = savePublisherConnection(payload);

		return Response.json({
			ok: true,
			connection,
			connections: getPublisherConnections(),
			message: connection.channel === "email"
				? "Email connection saved. SMTP sends newsletters; IMAP can be used to verify mailbox access."
				: "Connection setup saved. Complete the login inside n8n or the local browser profile.",
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Connection could not be saved.",
			},
			{ status: 400 },
		);
	}
};
