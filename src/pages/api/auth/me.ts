import type { APIRoute } from "astro";
import { countUsers, getCurrentUser } from "../../../server/auth-db";

export const prerender = false;

export const GET: APIRoute = ({ request }) => {
	const user = getCurrentUser(request);

	return Response.json({
		ok: true,
		user,
		users_ready: countUsers() > 0,
	});
};
