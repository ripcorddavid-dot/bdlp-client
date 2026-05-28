import type { APIRoute } from "astro";
import { resetPromptOverride, savePromptOverride } from "../../../server/prompt-studio-db";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const action = String(payload.action || "save");
		if (action === "reset") {
			resetPromptOverride(payload.prompt_id);
			return new Response(JSON.stringify({ ok: true, message: "Prompt override reset." }), {
				status: 200,
				headers: { "Content-Type": "application/json" },
			});
		}
		const override = savePromptOverride(payload);
		return new Response(JSON.stringify({ ok: true, message: "Prompt override saved.", override }), {
			status: 200,
			headers: { "Content-Type": "application/json" },
		});
	} catch (error) {
		return new Response(
			JSON.stringify({ ok: false, message: error instanceof Error ? error.message : "Could not save prompt override." }),
			{ status: 400, headers: { "Content-Type": "application/json" } },
		);
	}
};
