import type { APIRoute } from "astro";
import { getFreshNewsItems, getLatestNewsScanRun, getNewsSources } from "../../../server/news-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		latest_run: getLatestNewsScanRun(),
		sources: getNewsSources(100),
		items: getFreshNewsItems(24),
	});
};
