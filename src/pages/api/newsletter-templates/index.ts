import type { APIRoute } from "astro";
import { contextGateResponse, getAiContextReadiness } from "../../../server/context-readiness";
import {
	getNewsletterTemplates,
	saveNewsletterTemplate,
	type NewsletterTemplate,
} from "../../../server/newsletter-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		templates: getNewsletterTemplates(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const gate = contextGateResponse(getAiContextReadiness());
		if (gate) return gate;

		const payload = (await request.json().catch(() => ({}))) as Partial<Record<keyof NewsletterTemplate, unknown>>;
		const template = saveNewsletterTemplate(payload);

		return Response.json({
			ok: true,
			template,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not save newsletter template.",
			},
			{ status: 400 },
		);
	}
};
