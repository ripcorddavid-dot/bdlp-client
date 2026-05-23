import type { APIRoute } from "astro";
import { getCurrentUser } from "../../../../server/auth-db";
import { sendNewsletterTest } from "../../../../server/newsletter-mailer";
import { getNewsletterSendEvents } from "../../../../server/newsletter-subscriber-db";

export const prerender = false;

export const POST: APIRoute = async ({ params, request }) => {
	const user = getCurrentUser(request);
	if (!user) {
		return Response.json(
			{
				ok: false,
				message: "Sign in before sending a newsletter test.",
			},
			{ status: 401 },
		);
	}

	try {
		const result = await sendNewsletterTest(params.id || "", user);
		return Response.json({
			ok: true,
			message: `Test newsletter sent to ${user.email}.`,
			result,
			events: getNewsletterSendEvents(10),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Newsletter test send failed.",
				events: getNewsletterSendEvents(10),
			},
			{ status: 400 },
		);
	}
};
