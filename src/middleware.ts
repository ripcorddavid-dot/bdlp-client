import { defineMiddleware } from "astro:middleware";
import { getCurrentUser } from "./server/auth-db";
import { getServerEnvAny } from "./server/env";
import { isUnsafeMethod, validateSameOriginRequest } from "./server/request-security";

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

function isAutomationApi(pathname: string): boolean {
	return pathname.startsWith("/api/n8n/") || pathname.startsWith("/api/wordpress/blogs/");
}

function hasAutomationCredential(request: Request): boolean {
	const authHeader = request.headers.get("authorization") || "";
	return Boolean(request.headers.get("x-bdlp-token") || authHeader.toLowerCase().startsWith("bearer "));
}

export const onRequest = defineMiddleware((context, next) => {
	if (
		authRequired() &&
		context.url.pathname.startsWith("/api/") &&
		isUnsafeMethod(context.request.method) &&
		!(isAutomationApi(context.url.pathname) && hasAutomationCredential(context.request))
	) {
		const originGuard = validateSameOriginRequest(context.request);
		if (!originGuard.ok) {
			return Response.json(
				{
					ok: false,
					message: originGuard.message,
				},
				{ status: 403 },
			);
		}
	}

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
