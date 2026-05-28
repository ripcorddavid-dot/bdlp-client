import type { APIRoute } from "astro";
import { contextGateResponse } from "../../../server/context-readiness";
import { generateLeadFunnelPackage, type LeadFunnelInput } from "../../../server/funnel-builder";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const gate = contextGateResponse();
	if (gate) return gate;

	try {
		const payload = (await request.json().catch(() => ({}))) as LeadFunnelInput;
		const result = generateLeadFunnelPackage(payload);
		return Response.json({
			ok: true,
			result,
			message: result.summary,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Lead funnel could not be generated.",
			},
			{ status: 400 },
		);
	}
};
