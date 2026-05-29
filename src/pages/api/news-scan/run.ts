import type { APIRoute } from "astro";
import { jsonAccepted, jsonError, jsonOk } from "../../../server/api-response";
import { isAsyncRequest, trackSingletonRun } from "../../../server/async-route";
import { getFreshNewsItems, getLatestNewsScanRun, getNewsSources, runNewsScan, type NewsScanRun } from "../../../server/news-db";

export const prerender = false;

let activeNewsScan: Promise<NewsScanRun> | null = null;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as { async?: unknown };
		if (isAsyncRequest(payload.async)) {
			if (!activeNewsScan) {
				const tracked = trackSingletonRun(activeNewsScan, () => runNewsScan("manual"), () => {
					activeNewsScan = null;
				});
				activeNewsScan = tracked.promise;
			}
			return jsonAccepted({
				run: getLatestNewsScanRun(),
				sources: getNewsSources(100),
				items: getFreshNewsItems(24),
			});
		}

		const run = await runNewsScan("manual");
		return jsonOk({
			ok: run.status === "complete",
			run,
			sources: getNewsSources(100),
			items: getFreshNewsItems(24),
		});
	} catch (error) {
		return jsonError(error, "Could not run news scan.");
	}
};
