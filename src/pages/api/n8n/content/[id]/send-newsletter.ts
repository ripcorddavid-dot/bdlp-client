import type { APIRoute } from "astro";
import {
	authorizeAutomationRequest,
	markAutomationContent,
	recordAutomationRun,
} from "../../../../../server/automation-db";
import { getCalendarItem } from "../../../../../server/content-calendar-db";
import { sendNewsletterToActiveSubscribers } from "../../../../../server/newsletter-mailer";
import { assertPublishLockdownReady } from "../../../../../server/publish-lockdown";

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	const endpoint = "/api/n8n/content/:id/send-newsletter";
	const itemId = params.id || "";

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
		const item = getCalendarItem(itemId);
		if (!item || item.channel !== "newsletter") throw new Error("Newsletter content item not found.");
		assertPublishLockdownReady(itemId);
		if (!["approved", "sending", "failed"].includes(item.status)) {
			throw new Error("Only approved, sending, or failed newsletters can be sent.");
		}

		markAutomationContent(itemId, "sending", {
			provider: "smtp",
			message: "Newsletter send started.",
		});

		const result = await sendNewsletterToActiveSubscribers(itemId);
		const finalStatus = result.failed === 0 ? "published" : "failed";
		const event = markAutomationContent(itemId, finalStatus, {
			provider: "smtp",
			message_id: result.message_ids[0] || "",
			message: result.failed === 0
				? `Newsletter sent to ${result.sent} active recipient${result.sent === 1 ? "" : "s"}.`
				: `Newsletter sent to ${result.sent} recipient${result.sent === 1 ? "" : "s"} with ${result.failed} failure${result.failed === 1 ? "" : "s"}.`,
			recipient_count: result.recipient_count,
			sent: result.sent,
			failed: result.failed,
			failures: result.failures.slice(0, 10),
		});

		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: result.failed === 0 ? "success" : "failed",
			message: result.failed === 0 ? "Newsletter sent." : "Newsletter send completed with failures.",
			response_payload: {
				recipient_count: result.recipient_count,
				sent: result.sent,
				failed: result.failed,
				event_id: event.event.id,
			},
		});

		return Response.json({
			ok: result.failed === 0,
			result,
			event,
		}, { status: result.failed === 0 ? 200 : 207 });
	} catch (error) {
		recordAutomationRun({
			endpoint,
			method: "POST",
			item_id: itemId,
			status: "failed",
			message: error instanceof Error ? error.message : "Newsletter send failed.",
		});

		try {
			markAutomationContent(itemId, "failed", {
				provider: "smtp",
				error: error instanceof Error ? error.message : "Newsletter send failed.",
			});
		} catch {
			// The item may not exist or may not be a newsletter; the API response below is enough.
		}

		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Newsletter send failed.",
			},
			{ status: 400 },
		);
	}
};
