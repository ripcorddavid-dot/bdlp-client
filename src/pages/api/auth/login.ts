import type { APIRoute } from "astro";
import {
	AUTH_COOKIE,
	AUTH_SESSION_MAX_AGE_SECONDS,
	createSession,
	verifyUserLogin,
} from "../../../server/auth-db";
import { checkRateLimit, clearRateLimit } from "../../../server/request-security";

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
	const payload = (await request.json().catch(() => ({}))) as { login?: unknown; username?: unknown; email?: unknown; password?: unknown };
	const loginKey = String(payload.login || payload.username || payload.email || "blank").trim().toLowerCase();
	const rateLimit = checkRateLimit(request, "auth-login", loginKey, {
		maxAttempts: 8,
		windowMs: 10 * 60 * 1000,
		lockMs: 15 * 60 * 1000,
	});

	if (!rateLimit.ok) {
		return Response.json(
			{
				ok: false,
				message: rateLimit.message,
			},
			{
				status: 429,
				headers: rateLimit.retryAfterSeconds ? { "Retry-After": String(rateLimit.retryAfterSeconds) } : undefined,
			},
		);
	}

	try {
		const user = verifyUserLogin(payload.login || payload.username || payload.email, payload.password);
		const session = createSession(user.id);
		clearRateLimit(request, "auth-login", loginKey);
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
