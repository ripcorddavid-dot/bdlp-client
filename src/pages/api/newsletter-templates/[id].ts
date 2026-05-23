import type { APIRoute } from "astro";
import { deleteNewsletterTemplate, getNewsletterTemplates } from "../../../server/newsletter-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const template = getNewsletterTemplates(100).find((item) => item.id === params.id);

	if (!template) {
		return Response.json(
			{
				ok: false,
				message: "Newsletter template not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		template,
	});
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteNewsletterTemplate(params.id || ""),
	});
};
