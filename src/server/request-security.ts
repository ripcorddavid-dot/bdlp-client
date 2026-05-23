import { getServerEnv } from "./env";

type RateLimitBucket = {
	count: number;
	resetAt: number;
	lockedUntil: number;
};

type RateLimitOptions = {
	maxAttempts: number;
	windowMs: number;
	lockMs: number;
};

type GuardResult = {
	ok: boolean;
	message: string;
	retryAfterSeconds?: number;
};

const unsafeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const rateLimitBuckets = new Map<string, RateLimitBucket>();

function splitList(value: string): string[] {
	return value
		.split(",")
		.map((item) => item.trim())
		.filter(Boolean);
}

function allowedOrigins(request: Request): string[] {
	const requestOrigin = new URL(request.url).origin;
	return [requestOrigin, ...splitList(getServerEnv("BDLP_ALLOWED_ORIGINS"))]
		.map((origin) => origin.replace(/\/+$/, ""))
		.filter(Boolean);
}

function originMatches(value: string, allowed: string[]): boolean {
	try {
		const origin = new URL(value).origin.replace(/\/+$/, "");
		return allowed.includes(origin);
	} catch {
		return false;
	}
}

export function isUnsafeMethod(method: string): boolean {
	return unsafeMethods.has(method.toUpperCase());
}

export function validateSameOriginRequest(request: Request): GuardResult {
	if (!isUnsafeMethod(request.method)) {
		return { ok: true, message: "Safe method." };
	}

	const secFetchSite = (request.headers.get("sec-fetch-site") || "").toLowerCase();
	if (secFetchSite === "cross-site") {
		return {
			ok: false,
			message: "Cross-site writes are not allowed.",
		};
	}

	const allowed = allowedOrigins(request);
	const origin = request.headers.get("origin") || "";
	if (origin && !originMatches(origin, allowed)) {
		return {
			ok: false,
			message: "Request origin is not allowed.",
		};
	}

	const referer = request.headers.get("referer") || "";
	if (!origin && referer && !originMatches(referer, allowed)) {
		return {
			ok: false,
			message: "Request referrer is not allowed.",
		};
	}

	return { ok: true, message: "Origin accepted." };
}

function clientAddress(request: Request): string {
	const forwarded = request.headers.get("x-forwarded-for") || "";
	const firstForwarded = forwarded.split(",")[0]?.trim();
	return (
		firstForwarded ||
		request.headers.get("x-real-ip") ||
		request.headers.get("cf-connecting-ip") ||
		"local"
	).slice(0, 120);
}

function rateLimitKey(request: Request, scope: string, subject: string): string {
	return [
		scope.trim().toLowerCase().slice(0, 80),
		clientAddress(request),
		String(subject || "blank").trim().toLowerCase().slice(0, 160),
	].join(":");
}

function cleanupExpiredBuckets(now: number): void {
	for (const [key, bucket] of rateLimitBuckets) {
		if (bucket.resetAt <= now && bucket.lockedUntil <= now) {
			rateLimitBuckets.delete(key);
		}
	}
}

export function checkRateLimit(
	request: Request,
	scope: string,
	subject: string,
	options: RateLimitOptions,
): GuardResult {
	const now = Date.now();
	cleanupExpiredBuckets(now);

	const key = rateLimitKey(request, scope, subject);
	const existing = rateLimitBuckets.get(key);
	const bucket = existing && existing.resetAt > now
		? existing
		: {
			count: 0,
			resetAt: now + options.windowMs,
			lockedUntil: 0,
		};

	if (bucket.lockedUntil > now) {
		return {
			ok: false,
			message: "Too many attempts. Try again shortly.",
			retryAfterSeconds: Math.ceil((bucket.lockedUntil - now) / 1000),
		};
	}

	bucket.count += 1;
	if (bucket.count > options.maxAttempts) {
		bucket.lockedUntil = now + options.lockMs;
		rateLimitBuckets.set(key, bucket);
		return {
			ok: false,
			message: "Too many attempts. Try again shortly.",
			retryAfterSeconds: Math.ceil(options.lockMs / 1000),
		};
	}

	rateLimitBuckets.set(key, bucket);
	return { ok: true, message: "Rate limit accepted." };
}

export function clearRateLimit(request: Request, scope: string, subject: string): void {
	rateLimitBuckets.delete(rateLimitKey(request, scope, subject));
}

