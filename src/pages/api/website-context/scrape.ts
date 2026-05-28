import type { APIRoute } from "astro";
import {
	createWebsiteContextScan,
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

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as WebsiteContextRequest;
		const summaryOnly = payload.summary === true || payload.summary === "1";
		if (payload.async === true || payload.async === "1") {
			const scan = createWebsiteContextScan(payload);
			setTimeout(() => {
				runWebsiteContextScanById(scan.id).catch(() => {
					// runWebsiteContextScanById records normal scan failures in SQLite.
				});
			}, 0);
			return Response.json(
				{
					ok: true,
					accepted: true,
					scan: scanSummary(scan),
				},
				{ status: 202 },
			);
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
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Website context scan failed.",
			},
			{ status: 400 },
		);
	}
};
