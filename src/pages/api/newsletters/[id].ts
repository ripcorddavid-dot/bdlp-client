import type { APIRoute } from "astro";
import { deleteNewsletterDraft, getNewsletterDrafts } from "../../../server/newsletter-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const draft = getNewsletterDrafts(100).find((item) => item.id === params.id);

	if (!draft) {
		return Response.json(
			{
				ok: false,
				message: "Newsletter draft not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		draft,
	});
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteNewsletterDraft(params.id || ""),
	});
};
