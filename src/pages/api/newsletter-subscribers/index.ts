import type { APIRoute } from "astro";
import {
	getNewsletterSubscriberSummary,
	getNewsletterSubscribers,
	saveNewsletterSubscriber,
	type NewsletterSubscriberInput,
} from "../../../server/newsletter-subscriber-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		subscribers: getNewsletterSubscribers(),
		summary: getNewsletterSubscriberSummary(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as NewsletterSubscriberInput;
		const subscriber = saveNewsletterSubscriber(payload);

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
				message: error instanceof Error ? error.message : "Subscriber could not be saved.",
			},
			{ status: 400 },
		);
	}
};
