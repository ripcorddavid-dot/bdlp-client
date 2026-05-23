import type { APIRoute } from "astro";
import {
	authorizeAutomationRequest,
	getPublisherConnection,
	getPublisherConnectionSecret,
	recordAutomationRun,
} from "../../../../server/automation-db";

export const prerender = false;

export const GET: APIRoute = ({ params, request }) => {
	const endpoint = "/api/n8n/email-connections/:id";
	const connectionId = params.id || "";

	if (!authorizeAutomationRequest(request)) {
		recordAutomationRun({
			endpoint,
			method: "GET",
			item_id: connectionId,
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
		const connection = getPublisherConnection(connectionId);
		if (!connection || connection.channel !== "email") {
			throw new Error("Email connection was not found.");
		}

		const smtpPassword = getPublisherConnectionSecret(connection.id, "smtp");
		const imapPassword = getPublisherConnectionSecret(connection.id, "imap");
		const responsePayload = {
			ok: true,
			connection_id: connection.id,
			account_label: connection.account_label,
			status: connection.status,
			from: {
				name: connection.email_from_name,
				address: connection.email_from_address || connection.login_identifier,
			},
			smtp: {
				host: connection.smtp_host,
				port: connection.smtp_port,
				secure: Boolean(connection.smtp_secure),
				username: connection.smtp_username || connection.login_identifier,
				password: smtpPassword,
			},
			imap: {
				host: connection.imap_host,
				port: connection.imap_port,
				secure: Boolean(connection.imap_secure),
				username: connection.imap_username || connection.login_identifier,
				password: imapPassword,
			},
		};

		recordAutomationRun({
			endpoint,
			method: "GET",
			item_id: connection.id,
			status: "success",
			message: "Email connection credentials returned to automation.",
			response_payload: {
				connection_id: connection.id,
				smtp_secret_present: Boolean(smtpPassword),
				imap_secret_present: Boolean(imapPassword),
			},
		});

		return Response.json(responsePayload, {
			headers: {
				"Cache-Control": "no-store",
			},
		});
	} catch (error) {
		recordAutomationRun({
			endpoint,
			method: "GET",
			item_id: connectionId,
			status: "failed",
			message: error instanceof Error ? error.message : "Email connection credentials could not be loaded.",
		});

		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Email connection credentials could not be loaded.",
			},
			{ status: 400 },
		);
	}
};
