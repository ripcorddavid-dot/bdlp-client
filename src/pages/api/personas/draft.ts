import type { APIRoute } from "astro";
import { generatePersonaDraft, personaDraftVariants } from "../../../server/persona-db";

export const prerender = false;

export const GET: APIRoute = ({ url }) => {
	const variant = url.searchParams.get("variant") || "primary-buyer";

	return Response.json({
		ok: true,
		variants: personaDraftVariants,
		persona: generatePersonaDraft(variant),
	});
};
