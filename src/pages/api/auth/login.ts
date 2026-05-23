import type { APIRoute } from "astro";
import {
	AUTH_COOKIE,
	AUTH_SESSION_MAX_AGE_SECONDS,
	createSession,
	verifyUserLogin,
} from "../../../server/auth-db";

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as { login?: unknown; username?: unknown; email?: unknown; password?: unknown };
		const user = verifyUserLogin(payload.login || payload.username || payload.email, payload.password);
		const session = createSession(user.id);
		cookies.set(AUTH_COOKIE, session.token, {
			path: "/",
			httpOnly: true,
			sameSite: "lax",
			secure: new URL(request.url).protocol === "https:",
			maxAge: AUTH_SESSION_MAX_AGE_SECONDS,
		});

		return Response.json({
			ok: true,
			user: session.user,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not sign in.",
			},
			{ status: 401 },
		);
	}
};
