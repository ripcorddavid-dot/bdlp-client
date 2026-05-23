import type { APIRoute } from "astro";
import { deletePersona, getPersona } from "../../../server/persona-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const persona = getPersona(params.id || "");

	if (!persona) {
		return Response.json(
			{
				ok: false,
				message: "Persona not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		persona,
	});
};

export const DELETE: APIRoute = ({ params }) => {
	const deleted = deletePersona(params.id || "");

	return Response.json({
		ok: true,
		deleted,
	});
};
