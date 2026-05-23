import type { APIRoute } from "astro";
import {
	getBusinessProfile,
	getBusinessProfileDbPath,
	saveBusinessProfile,
} from "../../server/business-profile-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		profile: getBusinessProfile(),
		dbPath: getBusinessProfileDbPath(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const payload = await request.json();
		const profile = saveBusinessProfile(payload && typeof payload === "object" ? payload : {});

		return Response.json({
			ok: true,
			profile,
			dbPath: getBusinessProfileDbPath(),
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not save Business Context.",
			},
			{ status: 400 },
		);
	}
};
