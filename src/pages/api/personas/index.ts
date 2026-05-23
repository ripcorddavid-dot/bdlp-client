import type { APIRoute } from "astro";
import { getPersonas, savePersona, type Persona } from "../../../server/persona-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		personas: getPersonas(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as {
			mode?: "new" | "update";
			persona?: Partial<Record<keyof Persona, unknown>>;
		};
		const persona = savePersona(payload.persona || {}, payload.mode === "new" ? "new" : "update");

		return Response.json({
			ok: true,
			persona,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not save persona.",
			},
			{ status: 400 },
		);
	}
};
