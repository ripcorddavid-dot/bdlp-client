import type { APIRoute } from "astro";
import { getMediaAssets, saveUploadedMedia } from "../../../server/media-db";

export const prerender = false;

export const GET: APIRoute = () => {
	return Response.json({
		ok: true,
		assets: getMediaAssets(),
	});
};

export const POST: APIRoute = async ({ request }) => {
	try {
		const form = await request.formData();
		const files = [...form.getAll("files"), ...form.getAll("file")].filter((file): file is File => file instanceof File && Boolean(file.name));
		if (!files.length) throw new Error("Choose at least one file to upload.");

		const assets = [];
		for (const file of files) {
			assets.push(await saveUploadedMedia(file, {
				alt_text: form.get("alt_text"),
				source: form.get("source") || "media-library",
			}));
		}

		return Response.json({
			ok: true,
			asset: assets[0],
			assets,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not upload media.",
			},
			{ status: 400 },
		);
	}
};
