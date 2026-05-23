import type { APIRoute } from "astro";
import {
	deleteNewsletterSubscriber,
	getNewsletterSubscriber,
	getNewsletterSubscriberSummary,
	getNewsletterSubscribers,
	updateNewsletterSubscriber,
	type NewsletterSubscriberInput,
} from "../../../server/newsletter-subscriber-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const subscriber = getNewsletterSubscriber(params.id || "");
	if (!subscriber) return Response.json({ ok: false, message: "Subscriber not found." }, { status: 404 });

	return Response.json({
		ok: true,
		subscriber,
	});
};

export const PATCH: APIRoute = async ({ params, request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as NewsletterSubscriberInput;
		const subscriber = updateNewsletterSubscriber(params.id || "", payload);

		return Response.json({
			ok: true,
			subscriber,
			subscribers: getNewsletterSubscribers(),
			summary: getNewsletterSubscriberSummary(),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Subscriber could not be updated.",
			},
			{ status: 400 },
		);
	}
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteNewsletterSubscriber(params.id || ""),
		subscribers: getNewsletterSubscribers(),
		summary: getNewsletterSubscriberSummary(),
	});
};
