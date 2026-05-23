import type { APIRoute } from "astro";
import { deleteUser, getCurrentUser, updateUser, type AuthUser } from "../../../server/auth-db";

export const prerender = false;

function requireAdmin(request: Request): AuthUser {
	const user = getCurrentUser(request);
	if (!user) throw new Error("Sign in before managing users.");
	if (user.role !== "administrator") throw new Error("Administrator access is required.");
	return user;
}

function errorResponse(error: unknown): Response {
	const message = error instanceof Error ? error.message : "User management request failed.";
	const status = message.includes("Administrator")
		? 403
		: message.includes("Sign in")
			? 401
			: message.includes("not found")
				? 404
				: 400;
	return Response.json({ ok: false, message }, { status });
}

export const PATCH: APIRoute = async ({ params, request }) => {
	try {
		requireAdmin(request);
		const payload = await request.json().catch(() => ({}));
		const user = updateUser(params.id || "", payload);
		return Response.json({
			ok: true,
			user,
			message: "User updated.",
		});
	} catch (error) {
		return errorResponse(error);
	}
};

export const DELETE: APIRoute = ({ params, request }) => {
	try {
		const currentUser = requireAdmin(request);
		if ((params.id || "") === currentUser.id) {
			return Response.json({ ok: false, message: "Sign in as another administrator before deleting your own account." }, { status: 400 });
		}
		deleteUser(params.id || "");
		return Response.json({
			ok: true,
			message: "User deleted.",
		});
	} catch (error) {
		return errorResponse(error);
	}
};
