import type { APIRoute } from "astro";
import { createUser, getCurrentUser, listUsers, type AuthUser } from "../../../server/auth-db";

export const prerender = false;

function requireAdmin(request: Request): AuthUser {
	const user = getCurrentUser(request);
	if (!user) throw new Error("Sign in before managing users.");
	if (user.role !== "administrator") throw new Error("Administrator access is required.");
	return user;
}

function authError(error: unknown): Response {
	const message = error instanceof Error ? error.message : "User management request failed.";
	return Response.json(
		{ ok: false, message },
		{ status: message.includes("Administrator") ? 403 : 401 },
	);
}

export const GET: APIRoute = ({ request }) => {
	try {
		requireAdmin(request);
		return Response.json({
			ok: true,
			users: listUsers(50),
		});
	} catch (error) {
		return authError(error);
	}
};

export const POST: APIRoute = async ({ request }) => {
	try {
		requireAdmin(request);
		const payload = await request.json().catch(() => ({}));
		const user = createUser(payload);
		return Response.json({
			ok: true,
			user,
			message: "User created.",
		});
	} catch (error) {
		const message = error instanceof Error ? error.message : "Could not create user.";
		const status = message.includes("Administrator") ? 403 : message.includes("Sign in") ? 401 : 400;
		return Response.json({ ok: false, message }, { status });
	}
};
