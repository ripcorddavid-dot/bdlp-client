import type { APIRoute } from "astro";
import { getFreshNewsItems, getNewsSources, runNewsScan } from "../../../server/news-db";

export const prerender = false;

export const POST: APIRoute = async () => {
	const run = await runNewsScan("manual");

	return Response.json({
		ok: run.status === "complete",
		run,
		sources: getNewsSources(100),
		items: getFreshNewsItems(24),
	});
};
