import type { APIRoute } from "astro";
import { contextGateResponse, getAiContextReadiness } from "../../../server/context-readiness";
import { buildDefaultNewsletterDraft } from "../../../server/newsletter-db";

export const prerender = false;

export const GET: APIRoute = ({ url }) => {
	const gate = contextGateResponse(getAiContextReadiness());
	if (gate) return gate;

	const personaId = url.searchParams.get("persona_id") || "";
	const campaign = url.searchParams.get("campaign") || "";

	return Response.json({
		ok: true,
		draft: buildDefaultNewsletterDraft(personaId, campaign),
	});
};
