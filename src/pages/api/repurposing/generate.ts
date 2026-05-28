import type { APIRoute } from "astro";
import { contextGateResponse } from "../../../server/context-readiness";
import { generateRepurposedContent, type RepurposingInput } from "../../../server/repurposing-engine";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const gate = contextGateResponse();
	if (gate) return gate;

	try {
		const payload = (await request.json().catch(() => ({}))) as RepurposingInput;
		const result = generateRepurposedContent(payload);
		return Response.json({
			ok: true,
			result,
			message: result.summary,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Content could not be repurposed.",
			},
			{ status: 400 },
		);
	}
};
