import type { APIRoute } from "astro";
import { contextGateResponse, getAiContextReadiness } from "../../../../server/context-readiness";
import { createKimiJob, getKimiArtifacts, getKimiJobs, type KimiJobInput } from "../../../../server/kimi-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		jobs: getKimiJobs(),
		artifacts: getKimiArtifacts(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as KimiJobInput;
		if (String(payload.kind || "").trim() !== "chat") {
			const gate = contextGateResponse(getAiContextReadiness());
			if (gate) return gate;
		}
		const job = createKimiJob(payload);

		return Response.json({
			ok: true,
			job,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not create Kimi job.",
			},
			{ status: 400 },
		);
	}
};
