import type { APIRoute } from "astro";
import { seedDemoMode } from "../../../server/setup-wizard";

export const prerender = false;

export const POST: APIRoute = async () => {
	try {
		return Response.json(seedDemoMode());
	} catch (error) {
		return Response.json(
			{ ok: false, message: error instanceof Error ? error.message : "Could not seed demo mode." },
			{ status: 400 },
		);
	}
};
