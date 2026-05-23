import type { APIRoute } from "astro";
import { AUTH_COOKIE, deleteSession } from "../../../server/auth-db";

export const prerender = false;

export const POST: APIRoute = ({ request, cookies }) => {
	const token = cookies.get(AUTH_COOKIE)?.value || "";
	deleteSession(token);
	cookies.delete(AUTH_COOKIE, {
		path: "/",
		secure: new URL(request.url).protocol === "https:",
	});

	return Response.json({
		ok: true,
	});
};
