import type { APIRoute } from "astro";
import { contextGateResponse, getAiContextReadiness } from "../../../server/context-readiness";
import { getNewsletterDrafts, saveNewsletterDraft, type NewsletterDraft } from "../../../server/newsletter-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		drafts: getNewsletterDrafts(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const gate = contextGateResponse(getAiContextReadiness());
		if (gate) return gate;

		const payload = (await request.json().catch(() => ({}))) as Partial<Record<keyof NewsletterDraft, unknown>>;
		const draft = saveNewsletterDraft(payload);

		return Response.json({
			ok: true,
			draft,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not save newsletter draft.",
			},
			{ status: 400 },
		);
	}
};
