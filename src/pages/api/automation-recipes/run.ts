import type { APIRoute } from "astro";
import { contextGateResponse } from "../../../server/context-readiness";
import { runAutomationRecipe, type AutomationRecipeInput } from "../../../server/automation-recipes";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	const gate = contextGateResponse();
	if (gate) return gate;

	try {
		const payload = (await request.json().catch(() => ({}))) as AutomationRecipeInput;
		const result = runAutomationRecipe(payload);
		return Response.json({
			ok: true,
			result,
			message: result.summary,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Automation recipe could not be run.",
			},
			{ status: 400 },
		);
	}
};
