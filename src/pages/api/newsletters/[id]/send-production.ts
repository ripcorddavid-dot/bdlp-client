import type { APIRoute } from "astro";
import { getCurrentUser } from "../../../../server/auth-db";
import { markAutomationContent } from "../../../../server/automation-db";
import { getCalendarItem } from "../../../../server/content-calendar-db";
import { sendNewsletterToActiveSubscribers } from "../../../../server/newsletter-mailer";
import { getNewsletterSendEvents } from "../../../../server/newsletter-subscriber-db";
import { assertPublishLockdownReady } from "../../../../server/publish-lockdown";

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	const user = getCurrentUser(request);
	if (!user) {
		return Response.json(
			{
				ok: false,
				message: "Sign in before sending a production newsletter.",
			},
			{ status: 401 },
		);
	}

	const itemId = params.id || "";
	try {
		const item = getCalendarItem(itemId);
		if (!item || item.channel !== "newsletter") throw new Error("Newsletter content item not found.");
		assertPublishLockdownReady(itemId);
		if (!["approved", "sending", "failed"].includes(item.status)) {
			throw new Error("Only approved, sending, or failed newsletters can be sent.");
		}

		markAutomationContent(itemId, "sending", {
			provider: "smtp",
			message: `Manual newsletter send started by ${user.username || user.email}.`,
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

		return Response.json({
			ok: result.failed === 0,
			message: result.failed === 0 ? "Newsletter sent." : "Newsletter send completed with failures.",
			result,
			event,
			events: getNewsletterSendEvents(10),
		}, { status: result.failed === 0 ? 200 : 207 });
	} catch (error) {
		try {
			markAutomationContent(itemId, "failed", {
				provider: "smtp",
				error: error instanceof Error ? error.message : "Newsletter send failed.",
			});
		} catch {
			// The API response below covers item lookup and status failures.
		}

		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Newsletter send failed.",
				events: getNewsletterSendEvents(10),
			},
			{ status: 400 },
		);
	}
};
