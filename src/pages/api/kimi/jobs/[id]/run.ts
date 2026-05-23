import type { APIRoute } from "astro";
import { contextGateResponse, getAiContextReadiness } from "../../../../../server/context-readiness";
import { getKimiJob, runKimiJob } from "../../../../../server/kimi-db";

export const prerender = false;

export const POST: APIRoute = async ({ params }) => {
	try {
		const existing = getKimiJob(params.id || "");
		if (existing && existing.kind !== "chat") {
			const gate = contextGateResponse(getAiContextReadiness());
			if (gate) return gate;
		}
		const job = await runKimiJob(params.id || "");

		return Response.json({
			ok: true,
			job,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not run Kimi job.",
			},
			{ status: 400 },
		);
	}
};
