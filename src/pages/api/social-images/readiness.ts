import type { APIRoute } from "astro";
import { getSocialImageGenerationReadiness } from "../../../server/social-image-db";

export const prerender = false;

export const GET: APIRoute = async () => {
	const readiness = await getSocialImageGenerationReadiness();
	return new Response(JSON.stringify({ ok: readiness.ready, readiness }), {
		status: readiness.ready ? 200 : 409,
		headers: { "Content-Type": "application/json" },
	});
};
