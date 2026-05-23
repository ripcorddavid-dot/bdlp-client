import type { APIRoute } from "astro";
import { getLatestWebsiteContext, getWebsiteContextScans } from "../../../server/website-context-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		latest: getLatestWebsiteContext(),
		scans: getWebsiteContextScans(20),
	});
};
