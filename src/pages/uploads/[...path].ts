import { existsSync, readFileSync } from "node:fs";
import type { APIRoute } from "astro";
import { getMediaAssetByUrl, resolveMediaStoragePath } from "../../server/media-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const requestPath = String(params.path || "").replace(/\\/g, "/");
	if (!requestPath || requestPath.includes("..")) {
		return new Response("Not found", { status: 404 });
	}

	const asset = getMediaAssetByUrl(`/uploads/${requestPath}`);
	if (!asset) return new Response("Not found", { status: 404 });

	const storagePath = resolveMediaStoragePath(asset);
	if (!existsSync(storagePath)) return new Response("Not found", { status: 404 });

	return new Response(readFileSync(storagePath), {
		headers: {
			"Content-Type": asset.mime_type || "application/octet-stream",
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "public, max-age=31536000, immutable",
		},
	});
};
