import type { APIRoute } from "astro";
import { testPromptSandbox } from "../../../server/prompt-studio-db";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const result = testPromptSandbox(payload);
		return Response.json({ ok: true, result });
	} catch (error) {
		return Response.json(
			{ ok: false, message: error instanceof Error ? error.message : "Could not test prompt." },
			{ status: 400 },
		);
	}
};
