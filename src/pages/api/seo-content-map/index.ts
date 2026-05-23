import type { APIRoute } from "astro";
import { generateSeoContentMap, getSeoContentMaps } from "../../../server/seo-map-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		maps: getSeoContentMaps(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = await request.json().catch(() => ({}));
		const map = generateSeoContentMap(payload);
		return Response.json({ ok: true, map });
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not generate SEO content map.",
			},
			{ status: 400 },
		);
	}
};
