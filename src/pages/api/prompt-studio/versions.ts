import type { APIRoute } from "astro";
import { getPromptVersions, restorePromptVersion } from "../../../server/prompt-studio-db";

export const prerender = false;

export const GET: APIRoute = async ({ url }) => {
	const promptId = url.searchParams.get("prompt_id") || "";
	return Response.json({ ok: true, versions: getPromptVersions(promptId, 50) });
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const override = restorePromptVersion(payload.version_id);
		return Response.json({ ok: true, message: "Prompt version restored.", override });
	} catch (error) {
		return Response.json(
			{ ok: false, message: error instanceof Error ? error.message : "Could not restore prompt version." },
			{ status: 400 },
		);
	}
};
