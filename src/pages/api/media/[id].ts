import type { APIRoute } from "astro";
import { deleteMediaAsset, getMediaAsset } from "../../../server/media-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const asset = getMediaAsset(params.id || "");
	if (!asset) {
		return Response.json(
			{
				ok: false,
				message: "Media asset not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		asset,
	});
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteMediaAsset(params.id || ""),
	});
};
