import type { APIRoute } from "astro";
import {
	getAiContextSettings,
	saveAiContextSettings,
	type AiContextSettingsInput,
} from "../../server/ai-context-settings-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		settings: getAiContextSettings(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as AiContextSettingsInput;
		return Response.json({
			ok: true,
			settings: saveAiContextSettings(payload),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Context priority settings could not be saved.",
			},
			{ status: 400 },
		);
	}
};
