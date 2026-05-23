import type { APIRoute } from "astro";
import { generateFieldAssistSuggestion, type FieldAssistInput } from "../../../server/field-assist";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as FieldAssistInput;
		const result = await generateFieldAssistSuggestion(payload);

		return Response.json({
			ok: true,
			...result,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not generate field suggestion.",
			},
			{ status: 400 },
		);
	}
};
