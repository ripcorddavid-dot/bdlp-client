import type { APIRoute } from "astro";
import {
	deleteCalendarItem,
	getCalendarItem,
	updateCalendarItem,
	type CalendarItemInput,
} from "../../../../server/content-calendar-db";

export const prerender = false;

export const GET: APIRoute = ({ params }) => {
	const item = getCalendarItem(params.id || "");

	if (!item) {
		return Response.json(
			{
				ok: false,
				message: "Calendar item not found.",
			},
			{ status: 404 },
		);
	}

	return Response.json({
		ok: true,
		item,
	});
};

export const PATCH: APIRoute = async ({ params, request }) => {
	try {
		const payload = (await request.json().catch(() => ({}))) as CalendarItemInput;
		const item = updateCalendarItem(params.id || "", payload);

		return Response.json({
			ok: true,
			item,
		});
	} catch (error) {
		return Response.json(
			{
				ok: false,
				message: error instanceof Error ? error.message : "Could not update calendar item.",
			},
			{ status: 400 },
		);
	}
};

export const DELETE: APIRoute = ({ params }) => {
	return Response.json({
		ok: true,
		deleted: deleteCalendarItem(params.id || ""),
	});
};
