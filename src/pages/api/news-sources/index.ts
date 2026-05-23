import type { APIRoute } from "astro";
import { getNewsSources, saveNewsSource, type NewsSourceInput } from "../../../server/news-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		sources: getNewsSources(100),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as NewsSourceInput;
		const source = saveNewsSource(payload);
		return Response.json({
			ok: true,
			source,
			sources: getNewsSources(100),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "News source could not be saved.",
			},
			{ status: 400 },
		);
	}
};
