import { defineMiddleware } from "astro:middleware";
import { getCurrentUser } from "./server/auth-db";
import { getServerEnvAny } from "./server/env";

function authRequired(): boolean {
	const value = getServerEnvAny(["BDLP_REQUIRE_AUTH", "ASTRO_REQUIRE_AUTH"]).toLowerCase();
	return ["1", "true", "yes", "on", "required"].includes(value);
}

function isPublicPath(pathname: string): boolean {
	return (
		pathname === "/account/" ||
		pathname.startsWith("/api/auth/") ||
		pathname.startsWith("/api/n8n/") ||
		pathname.startsWith("/api/wordpress/blogs/") ||
		pathname.startsWith("/assets/") ||
		pathname.startsWith("/uploads/") ||
		pathname === "/favicon.ico" ||
		pathname === "/favicon.svg"
	);
}

export const onRequest = defineMiddleware((context, next) => {
	if (!authRequired() || isPublicPath(context.url.pathname)) {
		return next();
	}

	const user = getCurrentUser(context.request);
	if (user) return next();

	if (context.url.pathname.startsWith("/api/")) {
		return Response.json(
			{
				ok: false,
				message: "Sign in before using this API route.",
			},
			{ status: 401 },
		);
	}

	return context.redirect(`/account/?next=${encodeURIComponent(context.url.pathname + context.url.search)}`);
});
