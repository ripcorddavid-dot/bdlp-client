import type { APIRoute } from "astro";
import { getFreshNewsItems, getLatestNewsScanRun, getNewsSources, runNewsScan, type NewsScanRun } from "../../../server/news-db";

export const prerender = false;

let activeNewsScan: Promise<NewsScanRun> | null = null;

export const POST: APIRoute = async ({ request }) => {
	const payload = (await request.json().catch(() => ({}))) as { async?: unknown };
	if (payload.async === true || payload.async === "1") {
		if (!activeNewsScan) {
			activeNewsScan = new Promise<NewsScanRun>((resolve, reject) => {
				setTimeout(() => {
					runNewsScan("manual").then(resolve, reject);
				}, 0);
			});
			activeNewsScan.catch(() => undefined).finally(() => {
				activeNewsScan = null;
			});
		}
		return Response.json({
			ok: true,
			accepted: true,
			run: getLatestNewsScanRun(),
			sources: getNewsSources(100),
			items: getFreshNewsItems(24),
		}, { status: 202 });
	}

	const run = await runNewsScan("manual");

	return Response.json({
		ok: run.status === "complete",
		run,
		sources: getNewsSources(100),
		items: getFreshNewsItems(24),
	});
};
