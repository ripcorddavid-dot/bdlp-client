import type { APIRoute } from "astro";
import { jsonAccepted, jsonError, jsonOk } from "../../../server/api-response";
import { isAsyncRequest, scheduleBackgroundRun } from "../../../server/async-route";
import {
	createWebsiteContextScan,
	getWebsiteContextScan,
	runWebsiteContextScan,
	runWebsiteContextScanById,
	type WebsiteContextInput,
	type WebsiteContextScan,
} from "../../../server/website-context-db";

export const prerender = false;

type WebsiteContextRequest = WebsiteContextInput & {
	async?: unknown;
	summary?: unknown;
};

function scanSummary(scan: WebsiteContextScan) {
	return {
		id: scan.id,
		domain: scan.domain,
		start_url: scan.start_url,
		final_url: scan.final_url,
		status: scan.status,
		pages_scanned: scan.pages_scanned,
		error: scan.error,
		created_at: scan.created_at,
		updated_at: scan.updated_at,
		completed_at: scan.completed_at,
	};
}

export const GET: APIRoute = ({ url }) => {
	const id = String(url.searchParams.get("id") || "").trim();
	if (!id) {
		return jsonError("Missing website context scan id.", "Missing website context scan id.");
	}

	const scan = getWebsiteContextScan(id);
	if (!scan) {
		return jsonError("Website context scan was not found.", "Website context scan was not found.", 404);
	}

	return jsonOk({
		ok: scan.status === "complete",
		scan: scanSummary(scan),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as WebsiteContextRequest;
		const summaryOnly = payload.summary === true || payload.summary === "1";
		if (isAsyncRequest(payload.async)) {
			const scan = createWebsiteContextScan(payload);
			scheduleBackgroundRun(() => runWebsiteContextScanById(scan.id)).catch(() => {
				// runWebsiteContextScanById records normal scan failures in SQLite.
			});
			return jsonAccepted({ scan: scanSummary(scan) });
		}

		const scan = await runWebsiteContextScan(payload);
		return Response.json(
			{
				ok: scan.status === "complete",
				scan: summaryOnly ? scanSummary(scan) : scan,
			},
			{ status: scan.status === "complete" ? 200 : 400 },
		);
	} catch (error) {
		return jsonError(error, "Website context scan failed.");
	}
};
