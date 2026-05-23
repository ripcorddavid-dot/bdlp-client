import type { APIRoute } from "astro";
import {
	deleteNewsSource,
	getNewsSource,
	getNewsSources,
	updateNewsSource,
	type NewsSourceInput,
} from "../../../server/news-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const source = getNewsSource(params.id || "");
	if (!source) {
		return Response.json({ ok: false, message: "News source not found." }, { status: 404 });
	}

	return Response.json({
		ok: true,
		source,
	});
};

export const PATCH: APIRoute = async ({ params, request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as NewsSourceInput;
		const source = updateNewsSource(params.id || "", payload);
		return Response.json({
			ok: true,
			source,
			sources: getNewsSources(100),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "News source could not be updated.",
			},
			{ status: 400 },
		);
	}
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteNewsSource(params.id || ""),
		sources: getNewsSources(100),
	});
};
