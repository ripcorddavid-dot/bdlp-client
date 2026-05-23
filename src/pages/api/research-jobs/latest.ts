import type { APIRoute } from "astro";
import { getLatestResearchJob } from "../../../server/research-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		job: getLatestResearchJob(),
	});
};
