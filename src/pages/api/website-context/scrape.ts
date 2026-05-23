import type { APIRoute } from "astro";
import { runWebsiteContextScan, type WebsiteContextInput } from "../../../server/website-context-db";

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as WebsiteContextInput;
		const scan = await runWebsiteContextScan(payload);
		return Response.json(
			{
				ok: scan.status === "complete",
				scan,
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
