import { getServerEnvAny } from "./env";

export function getAppBasePath(): string {
	const configured = getServerEnvAny(["BDLP_BASE_PATH"], "/");
	const trimmed = configured.replace(/^\/+|\/+$/g, "");
	return trimmed ? `/${trimmed}` : "";
}

export function normalizePathname(pathname: string, base = getAppBasePath()): string {
	if (!base) return pathname;
	if (pathname === base || pathname === `${base}/`) return "/";
	if (pathname.startsWith(`${base}/`)) {
		const next = pathname.slice(base.length);
		return next.startsWith("/") ? next : `/${next}`;
	}

	return pathname;
}

export function isPublicAppPath(pathname: string): boolean {
	const path = normalizePathname(pathname);
	return (
		path === "/account/" ||
		path.startsWith("/api/auth/") ||
		path.startsWith("/api/n8n/") ||
		path.startsWith("/api/wordpress/blogs/") ||
		path.startsWith("/assets/") ||
		path.startsWith("/uploads/") ||
		path === "/favicon.ico" ||
		path === "/favicon.svg"
	);
}

export function isAutomationApiPath(pathname: string): boolean {
	const path = normalizePathname(pathname);
	return path.startsWith("/api/n8n/") || path.startsWith("/api/wordpress/blogs/");
}
