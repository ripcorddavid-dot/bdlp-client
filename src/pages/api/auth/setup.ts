import type { APIRoute } from "astro";
import {
	AUTH_COOKIE,
	AUTH_SESSION_MAX_AGE_SECONDS,
	createSession,
	createUser,
	hasUsers,
	type AuthUser,
} from "../../../server/auth-db";
import { checkRateLimit, clearRateLimit } from "../../../server/request-security";

export const prerender = false;

export const POST: APIRoute = async ({ request, cookies }) => {
	if (hasUsers()) {
		return Response.json(
			{
				ok: false,
				message: "Account setup is already complete.",
			},
			{ status: 409 },
		);
	}

	const rateLimit = checkRateLimit(request, "auth-setup", "first-admin", {
		maxAttempts: 5,
		windowMs: 60 * 60 * 1000,
		lockMs: 30 * 60 * 1000,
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
		const payload = (await request.json().catch(() => ({}))) as Partial<AuthUser> & { password?: string };
		const user = createUser({
			...payload,
			role: "administrator",
		});
		const session = createSession(user.id);
		clearRateLimit(request, "auth-setup", "first-admin");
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
				message: error instanceof Error ? error.message : "Could not set up account.",
			},
			{ status: 400 },
		);
	}
};
