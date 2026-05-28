import type { APIRoute } from "astro";
import { generateCampaignPackage, type CampaignBuilderInput } from "../../../server/campaign-builder";
import { contextGateResponse } from "../../../server/context-readiness";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const gate = contextGateResponse();
	if (gate) return gate;

	try {
		const payload = (await request.json().catch(() => ({}))) as CampaignBuilderInput;
		const result = generateCampaignPackage(payload);

		return Response.json({
			ok: true,
			result,
			message: result.summary,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Campaign package could not be generated.",
			},
			{ status: 400 },
		);
	}
};
